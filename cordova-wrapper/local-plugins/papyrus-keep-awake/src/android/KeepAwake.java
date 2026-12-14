package org.webosarchive.papyrus.keepawake;

import android.view.WindowManager;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;

/**
 * Sets or clears FLAG_KEEP_SCREEN_ON on the activity's window. The flag only
 * holds while the activity is visible, so Android itself drops it when the
 * app goes to the background and restores it on return; nothing to re-acquire.
 */
public class KeepAwake extends CordovaPlugin {
    @Override
    public boolean execute(String action, JSONArray args, final CallbackContext cb) {
        final boolean on;
        if ("keepAwake".equals(action)) on = true;
        else if ("allowSleep".equals(action)) on = false;
        else return false;

        cordova.getActivity().runOnUiThread(new Runnable() {
            public void run() {
                if (on) cordova.getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else cordova.getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                cb.success();
            }
        });
        return true;
    }
}
