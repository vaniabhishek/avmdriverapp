# INSTALLATION GUIDE — ANSHUL - DRIVE APP

**Target Platform:** Android 8.0 (API 26) or newer  
**Distribution:** Internal APK (No Google Play Store required)  

---

## 1. Installing the APK on an Android Phone

1. Transfer `app-debug.apk` (for local Wi-Fi testing) or signed `app-release.apk` (for production) to the Android phone via USB, WhatsApp, or Drive.
2. Open the APK file on the phone.
3. If prompted, enable **Install unknown apps** for your File Manager / Browser.
4. Tap **Install** and then **Open**.
5. On first fuel entry, grant **Camera** (and photo library) permissions when prompted.

## 2. Testing Over Local School / Office Wi-Fi

1. Ensure your PC and Android phone are on the **same Wi-Fi network**.
2. Start the backend API on your PC:
   ```bash
   cd backend
   npm run dev
   ```
3. Verify the backend answers on `http://localhost:4000/api/v1/health`.
4. Ensure Windows Defender Firewall allows incoming TCP connections on port `4000` for your private Wi-Fi network.
5. The test APK defaults to your PC LAN IP (`http://192.168.1.16:4000/api/v1`). If your PC's IP changes, open **Admin Mode → Server URL icon (top-right)** and enter `http://<PC-IP>:4000/api/v1`.
