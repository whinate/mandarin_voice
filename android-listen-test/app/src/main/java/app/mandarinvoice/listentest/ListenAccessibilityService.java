package app.mandarinvoice.listentest;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;

/**
 * Intentionally empty. It requests no events and cannot read window content.
 * Android's audio policy treats an app with an enabled accessibility service
 * differently when it captures the microphone during a call, and that is the
 * only thing this test relies on.
 */
public class ListenAccessibilityService extends AccessibilityService {
    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
    }

    @Override
    public void onInterrupt() {
    }
}
