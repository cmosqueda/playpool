package com.cmosqueda.playpool.capacitor;

import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "PlayPoolShield";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        installNavigationGuard();
        installAdShield();
    }

    /**
     * Embeds must never be able to launch other apps or the browser. Capacitor's default client opens any
     * off-origin URL in an external app, which is exactly what ad redirects and pop-unders want.
     * Frames navigate on their own; the top frame may only stay on the app's own origin.
     */
    private void installNavigationGuard() {
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri url = request.getUrl();
                String scheme = url.getScheme();
                if ("data".equals(scheme) || "blob".equals(scheme) || "about".equals(scheme)) {
                    return super.shouldOverrideUrlLoading(view, request);
                }
                if ("https".equals(scheme) && "localhost".equals(url.getHost())) {
                    return super.shouldOverrideUrlLoading(view, request);
                }
                Log.i(TAG, "Blocked top-level navigation to " + url.getHost());
                return true;
            }
        });
    }

    /**
     * Injects PlayPool's ad shield (the same script the browser userscript uses) into every frame before
     * the page's own scripts run, so provider embeds get popup, redirect, ad-network and click-trap blocking.
     * The script announces itself to the app as the companion shield, which is how the player knows it can
     * relax the iframe sandbox. Without WebView support the app falls back to the strict sandbox.
     */
    private void installAdShield() {
        WebView webView = getBridge().getWebView();
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            Log.w(TAG, "WebView has no document-start script support; ad shield disabled");
            return;
        }
        try (InputStream in = getAssets().open("playpool-shield.user.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            String script = new String(out.toByteArray(), StandardCharsets.UTF_8);
            WebViewCompat.addDocumentStartJavaScript(webView, script, Collections.singleton("*"));
        } catch (IOException | IllegalArgumentException e) {
            Log.e(TAG, "Could not install ad shield", e);
        }
    }
}
