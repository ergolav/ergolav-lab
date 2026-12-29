// Η εφαρμογή Android (android/, docs/android.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const manifest = fs.readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');

test('Android: δηλωμένες όσες οθόνες ψάχνει η βιβλιοθήκη στο άνοιγμα (χωρίς τη ManageDataLauncherActivity έκλεινε αμέσως, 29/12)', () => {
  for(const name of ['ManageDataLauncherActivity', 'FocusActivity', 'NotificationPermissionRequestActivity'])
    assert.match(manifest, new RegExp(`<activity\\s+android:name="com\\.google\\.androidbrowserhelper\\.trusted\\.${name}"`), name);
});
