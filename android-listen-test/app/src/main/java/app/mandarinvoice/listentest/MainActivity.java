package app.mandarinvoice.listentest;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.content.FileProvider;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Comparator;

/** One screen: setup status, a Start/Stop button, a live meter, and the recordings. */
public class MainActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private TextView setupText;
    private Button a11yButton;
    private Button startStop;
    private TextView liveText;
    private LinearLayout list;
    private MediaPlayer player;
    private boolean wasRunning;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            refreshLive();
            handler.postDelayed(this, 250);
        }
    };

    static boolean isAccessibilityEnabled(Context c) {
        String enabled = Settings.Secure.getString(c.getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        String me = new ComponentName(c, ListenAccessibilityService.class).flattenToString();
        return enabled != null && enabled.toLowerCase().contains(me.toLowerCase());
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int pad = dp(16);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad, pad, pad);
        root.setFitsSystemWindows(true);

        TextView title = text("Listen Test", 22, true);
        root.addView(title);
        root.addView(text("Checks whether this phone lets an app hear your voice while another "
                + "app is on a call. Recordings stay on this phone unless you share one. "
                + "This app has no internet access.", 14, false));

        setupText = text("", 15, false);
        setupText.setPadding(0, pad, 0, 0);
        root.addView(setupText);

        a11yButton = new Button(this);
        a11yButton.setText("Open accessibility settings");
        a11yButton.setOnClickListener(v ->
                startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        root.addView(a11yButton);

        Button appInfo = new Button(this);
        appInfo.setText("Open app info (to allow restricted settings)");
        appInfo.setOnClickListener(v -> startActivity(
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null))));
        root.addView(appInfo);

        startStop = new Button(this);
        startStop.setTextSize(20);
        startStop.setPadding(0, dp(24), 0, dp(24));
        startStop.setOnClickListener(v -> onStartStop());
        root.addView(startStop);

        liveText = text("", 18, true);
        liveText.setPadding(0, dp(8), 0, pad);
        root.addView(liveText);

        root.addView(text("Recordings", 18, true));
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        root.addView(list);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(root);
        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshSetup();
        refreshList();
        handler.post(tick);
    }

    @Override
    protected void onPause() {
        handler.removeCallbacks(tick);
        stopPlayer();
        super.onPause();
    }

    private void refreshSetup() {
        boolean a11y = isAccessibilityEnabled(this);
        boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        setupText.setText((mic ? "✓ Microphone allowed" : "✗ Microphone not allowed yet (tap Start)")
                + "\n" + (a11y ? "✓ Accessibility service is on"
                : "✗ Accessibility service is OFF. Recording still runs, but expect silence "
                + "during calls. Turn on \"Listen Test\" in accessibility settings. If the "
                + "switch is greyed out, open app info, tap the three dots, and choose "
                + "\"Allow restricted settings\" first."));
        a11yButton.setVisibility(a11y ? View.GONE : View.VISIBLE);
    }

    private void onStartStop() {
        if (RecorderService.running) {
            startService(new Intent(this, RecorderService.class)
                    .setAction(RecorderService.ACTION_STOP));
            return;
        }
        boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        boolean notif = Build.VERSION.SDK_INT < 33
                || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        if (!mic || !notif) {
            requestPermissions(Build.VERSION.SDK_INT >= 33
                    ? new String[]{Manifest.permission.RECORD_AUDIO,
                            Manifest.permission.POST_NOTIFICATIONS}
                    : new String[]{Manifest.permission.RECORD_AUDIO}, 1);
            return;
        }
        stopPlayer();
        startForegroundService(new Intent(this, RecorderService.class)
                .setAction(RecorderService.ACTION_START));
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        refreshSetup();
    }

    private void refreshLive() {
        boolean running = RecorderService.running;
        startStop.setText(running ? "Stop listening" : "Start listening");
        if (running) {
            long secs = (System.currentTimeMillis() - RecorderService.startedAt) / 1000;
            String state;
            if (RecorderService.silencedBySystem || RecorderService.chunkIsDigitalSilence) {
                state = "SILENCE: Android is blocking the microphone";
            } else if (RecorderService.levelDb < -45) {
                state = "Hearing the microphone (quiet)";
            } else {
                state = "Hearing you";
            }
            liveText.setText(String.format("%d:%02d  %s\nLevel %d dB  %s",
                    secs / 60, secs % 60, state, RecorderService.levelDb,
                    bar(RecorderService.levelDb)));
        } else {
            String err = RecorderService.error;
            liveText.setText(err == null ? "Not listening" : "Stopped with an error: " + err);
        }
        if (wasRunning && !running) {
            refreshList();
        }
        wasRunning = running;
    }

    private static String bar(int db) {
        int n = Math.max(0, Math.min(20, (db + 60) / 3));
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 20; i++) {
            sb.append(i < n ? '█' : '░');
        }
        return sb.toString();
    }

    private void refreshList() {
        list.removeAllViews();
        File[] files = RecorderService.recordingsDir(this)
                .listFiles((d, name) -> name.endsWith(".wav"));
        if (files == null || files.length == 0) {
            list.addView(text("None yet.", 14, false));
            return;
        }
        Arrays.sort(files, Comparator.comparing(File::getName).reversed());
        for (File f : files) {
            list.addView(row(f));
        }
    }

    private View row(File wav) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(0, dp(12), 0, dp(12));
        box.addView(text(wav.getName(), 15, true));
        final String summary = readSummary(wav);
        box.addView(text(summary, 14, false));

        LinearLayout buttons = new LinearLayout(this);
        Button play = new Button(this);
        play.setText("Play");
        play.setOnClickListener(v -> play(wav));
        Button share = new Button(this);
        share.setText("Share");
        share.setOnClickListener(v -> share(wav, summary));
        Button delete = new Button(this);
        delete.setText("Delete");
        delete.setOnClickListener(v -> {
            stopPlayer();
            wav.delete();
            RecorderService.summaryFile(wav).delete();
            refreshList();
        });
        buttons.addView(play);
        buttons.addView(share);
        buttons.addView(delete);
        box.addView(buttons);
        return box;
    }

    private static String readSummary(File wav) {
        try {
            return new String(Files.readAllBytes(RecorderService.summaryFile(wav).toPath())).trim();
        } catch (Exception e) {
            return "(no summary)";
        }
    }

    private void play(File wav) {
        stopPlayer();
        try {
            player = new MediaPlayer();
            player.setDataSource(wav.getPath());
            player.prepare();
            player.start();
        } catch (Exception e) {
            liveText.setText("Could not play: " + e.getMessage());
        }
    }

    private void stopPlayer() {
        if (player != null) {
            player.release();
            player = null;
        }
    }

    private void share(File wav, String summary) {
        Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".files", wav);
        Intent send = new Intent(Intent.ACTION_SEND)
                .setType("audio/wav")
                .putExtra(Intent.EXTRA_STREAM, uri)
                .putExtra(Intent.EXTRA_TEXT, wav.getName() + "\n" + summary)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivity(Intent.createChooser(send, "Share recording"));
    }

    private TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        if (bold) {
            t.setTypeface(Typeface.DEFAULT_BOLD);
        }
        t.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return t;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
