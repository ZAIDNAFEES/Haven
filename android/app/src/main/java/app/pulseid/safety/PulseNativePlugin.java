package app.pulseid.safety;

import android.content.Context;
import android.content.Intent;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PulseNative")
public class PulseNativePlugin extends Plugin {

    private String findFlashCameraId(CameraManager manager) {
        try {
            String fallbackId = null;
            for (String id : manager.getCameraIdList()) {
                CameraCharacteristics chars = manager.getCameraCharacteristics(id);
                Boolean hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                Integer facing = chars.get(CameraCharacteristics.LENS_FACING);
                if (Boolean.TRUE.equals(hasFlash)) {
                    if (facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                        return id;
                    }
                    if (fallbackId == null) {
                        fallbackId = id;
                    }
                }
            }
            return fallbackId;
        } catch (Exception e) {
            return null;
        }
    }

    @PluginMethod
    public void isTorchAvailable(PluginCall call) {
        CameraManager manager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
        boolean available = manager != null && findFlashCameraId(manager) != null;
        JSObject ret = new JSObject();
        ret.put("available", available);
        call.resolve(ret);
    }

    @PluginMethod
    public void setTorch(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        JSObject ret = new JSObject();
        try {
            CameraManager manager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
            if (manager == null) {
                ret.put("active", false);
                call.resolve(ret);
                return;
            }
            String cameraId = findFlashCameraId(manager);
            if (cameraId == null) {
                ret.put("active", false);
                call.resolve(ret);
                return;
            }
            manager.setTorchMode(cameraId, enabled);
            ret.put("active", enabled);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("active", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void openExternalIntent(PluginCall call) {
        String url = call.getString("url", "");
        JSObject ret = new JSObject();
        if (url == null || url.isEmpty()) {
            ret.put("opened", false);
            call.resolve(ret);
            return;
        }
        try {
            Uri uri = Uri.parse(url);
            Intent intent;
            if (url.startsWith("tel:")) {
                intent = new Intent(Intent.ACTION_DIAL, uri);
            } else if (url.startsWith("sms:") || url.startsWith("smsto:")) {
                intent = new Intent(Intent.ACTION_SENDTO, uri);
            } else {
                intent = new Intent(Intent.ACTION_VIEW, uri);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("opened", false);
            call.resolve(ret);
        }
    }
}
