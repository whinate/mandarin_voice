package app.mandarinvoice.listentest;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRecorder;
import android.os.IBinder;

import java.io.File;
import java.io.FileWriter;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Records the microphone with the VOICE_RECOGNITION source into a 16 kHz mono
 * WAV file inside the app's private storage, and keeps simple statistics that
 * tell real audio apart from the silence Android hands to a blocked app.
 */
public class RecorderService extends Service {
    static final String ACTION_START = "app.mandarinvoice.listentest.START";
    static final String ACTION_STOP = "app.mandarinvoice.listentest.STOP";

    static final int SAMPLE_RATE = 16000;
    private static final int CHUNK = SAMPLE_RATE / 10; // 100 ms
    private static final long MAX_MILLIS = 30 * 60 * 1000L;
    private static final String CHANNEL = "listening";

    // Live state read by MainActivity while a recording runs.
    static volatile boolean running;
    static volatile long startedAt;
    static volatile int levelDb = -120;
    static volatile boolean chunkIsDigitalSilence;
    static volatile boolean silencedBySystem;
    static volatile String error;

    private volatile boolean stopRequested;
    private Thread worker;

    static File recordingsDir(Context c) {
        File dir = new File(c.getFilesDir(), "recordings");
        dir.mkdirs();
        return dir;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopRequested = true;
            if (worker == null) {
                stopSelf();
            }
            return START_NOT_STICKY;
        }
        if (worker != null) {
            return START_NOT_STICKY;
        }
        startForeground(1, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        final boolean a11y = MainActivity.isAccessibilityEnabled(this);
        stopRequested = false;
        error = null;
        running = true;
        startedAt = System.currentTimeMillis();
        worker = new Thread(() -> record(a11y), "recorder");
        worker.start();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        stopRequested = true;
        super.onDestroy();
    }

    private Notification buildNotification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(
                new NotificationChannel(CHANNEL, "Listening", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1,
                new Intent(this, RecorderService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("Listen Test is recording")
                .setContentText("Tap Stop when you finish your call.")
                .setContentIntent(open)
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null, "Stop", stop).build())
                .build();
    }

    private void record(boolean a11yEnabled) {
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        File wav = new File(recordingsDir(this), "listen-" + stamp + ".wav");
        AudioManager am = getSystemService(AudioManager.class);
        AudioRecord rec = null;

        long chunks = 0;
        long zeroChunks = 0;
        long checks = 0;
        long silencedChecks = 0;
        int maxPeak = 0;
        Set<String> modes = new LinkedHashSet<>();
        Set<String> devices = new LinkedHashSet<>();

        try (RandomAccessFile out = new RandomAccessFile(wav, "rw")) {
            out.write(new byte[44]);
            int min = AudioRecord.getMinBufferSize(SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            rec = new AudioRecord.Builder()
                    .setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION)
                    .setAudioFormat(new AudioFormat.Builder()
                            .setSampleRate(SAMPLE_RATE)
                            .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .build())
                    .setBufferSizeInBytes(Math.max(min, CHUNK * 8))
                    .build();
            rec.startRecording();
            if (rec.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                throw new IllegalStateException("Android refused to start recording");
            }

            short[] buf = new short[CHUNK];
            ByteBuffer bytes = ByteBuffer.allocate(CHUNK * 2).order(ByteOrder.LITTLE_ENDIAN);
            while (!stopRequested && System.currentTimeMillis() - startedAt < MAX_MILLIS) {
                int n = rec.read(buf, 0, buf.length);
                if (n < 0) {
                    throw new IllegalStateException("Microphone read failed (" + n + ")");
                }
                if (n == 0) {
                    continue;
                }
                int peak = 0;
                bytes.clear();
                for (int i = 0; i < n; i++) {
                    int v = Math.abs(buf[i]);
                    if (v > peak) {
                        peak = v;
                    }
                    bytes.putShort(buf[i]);
                }
                out.write(bytes.array(), 0, n * 2);

                chunks++;
                if (peak == 0) {
                    zeroChunks++;
                }
                if (peak > maxPeak) {
                    maxPeak = peak;
                }
                chunkIsDigitalSilence = peak == 0;
                levelDb = toDb(peak);

                if (chunks % 5 == 1) {
                    checks++;
                    AudioRecordingConfiguration cfg = rec.getActiveRecordingConfiguration();
                    boolean silenced = cfg != null && cfg.isClientSilenced();
                    if (silenced) {
                        silencedChecks++;
                    }
                    silencedBySystem = silenced;
                    modes.add(modeName(am.getMode()));
                    AudioDeviceInfo dev = rec.getRoutedDevice();
                    if (dev != null) {
                        devices.add(deviceName(dev.getType()));
                    }
                }
            }
            writeWavHeader(out, chunksToBytes(out));
        } catch (Exception e) {
            error = e.getMessage() == null ? e.toString() : e.getMessage();
        } finally {
            if (rec != null) {
                try {
                    rec.stop();
                } catch (Exception ignored) {
                }
                rec.release();
            }
        }

        if (chunks == 0) {
            wav.delete();
        } else {
            writeSummary(wav, a11yEnabled, chunks, zeroChunks, checks, silencedChecks,
                    maxPeak, modes, devices);
        }
        running = false;
        silencedBySystem = false;
        worker = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private static long chunksToBytes(RandomAccessFile out) throws java.io.IOException {
        return out.length() - 44;
    }

    private void writeSummary(File wav, boolean a11y, long chunks, long zeroChunks, long checks,
            long silencedChecks, int maxPeak, Set<String> modes, Set<String> devices) {
        int zeroPct = (int) Math.round(100.0 * zeroChunks / chunks);
        int silencedPct = checks == 0 ? 0 : (int) Math.round(100.0 * silencedChecks / checks);
        int peakDb = toDb(maxPeak);
        String verdict;
        if (zeroPct >= 90) {
            verdict = "SILENCE. Android blocked the microphone.";
        } else if (zeroPct >= 10 || silencedPct >= 10) {
            verdict = "PARTLY BLOCKED. Real audio for part of the time only.";
        } else if (peakDb < -45) {
            verdict = "VERY QUIET. Audio arrived but at a very low level.";
        } else {
            verdict = "REAL AUDIO captured.";
        }
        String text = verdict + "\n"
                + "Length: " + (chunks / 10) + " s\n"
                + "Accessibility service: " + (a11y ? "on" : "OFF") + "\n"
                + "Pure silence: " + zeroPct + "% of the time\n"
                + "Android reported us silenced: " + silencedPct + "% of checks\n"
                + "Loudest moment: " + peakDb + " dB (0 is maximum)\n"
                + "Phone audio mode seen: " + String.join(", ", modes) + "\n"
                + "Microphone used: " + String.join(", ", devices) + "\n"
                + "Phone: " + android.os.Build.MODEL + ", Android " + android.os.Build.VERSION.RELEASE
                + " (API " + android.os.Build.VERSION.SDK_INT + ")\n"
                + (error == null ? "" : "Error: " + error + "\n");
        try (FileWriter w = new FileWriter(summaryFile(wav))) {
            w.write(text);
        } catch (Exception ignored) {
        }
    }

    static File summaryFile(File wav) {
        return new File(wav.getPath().replace(".wav", ".txt"));
    }

    static int toDb(int peak) {
        return peak <= 0 ? -120 : (int) Math.round(20 * Math.log10(peak / 32768.0));
    }

    private static String modeName(int mode) {
        switch (mode) {
            case AudioManager.MODE_NORMAL:
                return "normal";
            case AudioManager.MODE_RINGTONE:
                return "ringing";
            case AudioManager.MODE_IN_CALL:
                return "phone call";
            case AudioManager.MODE_IN_COMMUNICATION:
                return "internet call";
            case AudioManager.MODE_CALL_SCREENING:
                return "call screening";
            default:
                return "mode " + mode;
        }
    }

    private static String deviceName(int type) {
        switch (type) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC:
                return "phone microphone";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
            case AudioDeviceInfo.TYPE_BLE_HEADSET:
                return "Bluetooth headset";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                return "wired headset";
            case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_USB_DEVICE:
                return "USB microphone";
            case AudioDeviceInfo.TYPE_TELEPHONY:
                return "telephony";
            default:
                return "device type " + type;
        }
    }

    private static void writeWavHeader(RandomAccessFile out, long dataBytes) throws java.io.IOException {
        ByteBuffer h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        h.put("RIFF".getBytes());
        h.putInt((int) (36 + dataBytes));
        h.put("WAVE".getBytes());
        h.put("fmt ".getBytes());
        h.putInt(16);
        h.putShort((short) 1); // PCM
        h.putShort((short) 1); // mono
        h.putInt(SAMPLE_RATE);
        h.putInt(SAMPLE_RATE * 2);
        h.putShort((short) 2);
        h.putShort((short) 16);
        h.put("data".getBytes());
        h.putInt((int) dataBytes);
        out.seek(0);
        out.write(h.array());
    }
}
