package com.bingofamiliar.tv;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/** El bingo entero dentro de la tele. Por el wifi de casa solo atiende a los móviles que escanean el QR. */
public class MainActivity extends Activity {
    // Dominio reservado por Android para páginas de la propia app: nunca sale a internet
    private static final String HOME = "appassets.androidplatform.net";
    private WebView web;
    private Voice voice;
    private Red red;
    private View splash;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Primero se enseña la portada de la app: crear el WebView tarda segundos en esta tele
        root = new FrameLayout(this);
        splash = buildSplash();
        root.addView(splash, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        // Cuando ya se ha pintado la splash, se prepara el WebView por debajo
        root.postDelayed(new Runnable() { @Override public void run() { startWeb(); } }, 120);
        // Si la página no avisa por lo que sea, la portada no se queda tapada para siempre
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override public void run() { hideSplash(); }
        }, 25000);
    }

    private FrameLayout root;

    private void startWeb() {
        if (web != null) return;
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(8, 38, 42));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        voice = new Voice(web);
        web.addJavascriptInterface(voice, "BingoVoz");
        web.addJavascriptInterface(new App(), "BingoApp");
        red = new Red(this, web);
        web.addJavascriptInterface(red, "BingoRed");
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) { android.util.Log.i("BINGO", m.message()); return true; }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String p = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
                try { if (HOME.equals(u.getHost())) return new WebResourceResponse(type(p), "utf-8", getAssets().open("www" + p)); }
                catch (IOException e) { /* no existe */ }
                return new WebResourceResponse("text/plain", "utf-8", 404, "No encontrado", null, new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !HOME.equals(Uri.parse(url).getHost()); }
        });
        root.addView(web, 0, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.loadUrl("https://" + HOME + "/");
        web.requestFocus();
    }

    private View buildSplash() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.rgb(8, 38, 42));
        box.setClickable(true);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER); // la fila ocupa todo el ancho: sin esto, las letras se van a la izquierda
        Typeface face = Typeface.DEFAULT_BOLD;
        try { face = Typeface.createFromAsset(getAssets(), "www/vendor/bowlby.ttf"); } catch (Exception e) { /* la de antes */ }
        int[] colors = {0xFFE23D2A, 0xFFF2A71B, 0xFF179A8E, 0xFFE8628F, 0xFF2F62C9};
        String word = "BINGO";
        int size = dp(104);
        for (int i = 0; i < word.length(); i++) {
            TextView t = new TextView(this);
            t.setText(String.valueOf(word.charAt(i)));
            t.setTextColor(0xFFFFF3DA);
            t.setTypeface(face);
            t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size * 0.62f);
            t.setGravity(Gravity.CENTER);
            GradientDrawable ball = new GradientDrawable();
            ball.setShape(GradientDrawable.OVAL);
            ball.setColor(colors[i]);
            t.setBackground(ball);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(size, size);
            lp.setMargins(dp(7), 0, dp(7), 0);
            row.addView(t, lp);
        }
        box.addView(row);
        TextView wait = new TextView(this);
        wait.setText("Preparando el bombo…");
        wait.setTextColor(0xFFA9C9C0);
        wait.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 20);
        LinearLayout.LayoutParams wl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        wl.setMargins(0, dp(34), 0, 0);
        box.addView(wait, wl);
        return box;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private void hideSplash() {
        if (splash == null) return;
        final View s = splash;
        splash = null;
        s.animate().alpha(0f).setDuration(250).withEndAction(new Runnable() {
            @Override public void run() { s.setVisibility(View.GONE); }
        }).start();
    }

    private class App {
        // La página avisa cuando ya está pintada y el 3D compilado
        @JavascriptInterface public void listo() {
            runOnUiThread(new Runnable() { @Override public void run() { hideSplash(); } });
        }
        @JavascriptInterface public void salir() {
            runOnUiThread(new Runnable() { @Override public void run() { finish(); } });
        }
    }

    private static String type(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
    }

    // Atrás cierra la ventana abierta o para la partida; con la partida parada, sale
    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK) { e.startTracking(); return true; }
        return super.onKeyDown(code, e);
    }
    @Override public boolean onKeyUp(int code, KeyEvent e) {
        if (code != KeyEvent.KEYCODE_BACK) return super.onKeyUp(code, e);
        if (e.isCanceled()) return true;
        if (web == null) { finish(); return true; }
        web.evaluateJavascript("!!(window.bingoAtras&&bingoAtras())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String used) { if (!"true".equals(used)) finish(); }
        });
        return true;
    }

    @Override public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (on) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    // Al salir a otra app la partida se queda en pausa, para no perder bolas
    @Override protected void onPause() {
        super.onPause();
        if (web != null) {
            web.evaluateJavascript("window.bingoFuera&&bingoFuera()", null);
            voice.stop();
            web.onPause();
        }
    }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() {
        if (red != null) red.close();
        if (voice != null) voice.close();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
