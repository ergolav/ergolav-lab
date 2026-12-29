package app.ergolav;

import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;

import androidx.browser.customtabs.CustomTabsCallback;

public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Στο Android 8.0 ο προσανατολισμός σε διάφανη οθόνη ρίχνει την εφαρμογή (GoogleChromeLabs/bubblewrap#496).
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }
    }

    // Η προεπιλογή της βιβλιοθήκης αφήνει το Chrome να κλείσει την εφαρμογή, π.χ. όσο λείπει το assetlinks.json. Εδώ απλώς φαίνεται η γραμμή διεύθυνσης.
    @Override
    protected CustomTabsCallback getCustomTabsCallback() {
        return new CustomTabsCallback();
    }
}
