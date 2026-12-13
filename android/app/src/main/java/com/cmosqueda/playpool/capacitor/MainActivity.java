package com.cmosqueda.playpool.capacitor;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Must be registered before super.onCreate so its load() runs ahead of the first page load.
        registerPlugin(PlayPoolNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
