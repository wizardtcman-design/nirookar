import { Clipboard } from "react-native";

/**
 * کپی متن در کلیپ‌بورد موبایل — بیلد 017.
 *
 * کتابخانه‌های expo-clipboard و @react-native-clipboard/clipboard در پروژه نصب
 * نیستند (قانون: افزودن وابستگی بومی جدید ممنوع)؛ از ماژول داخلی React Native
 * استفاده می‌شود که هنوز در دسترس است (deprecated اما کارا). شکست کپی
 * بی‌صدا است — تماس‌گیرنده پیام موفقیت/خطای خودش را کنترل می‌کند.
 *
 * @returns true اگر کپی انجام شد
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    Clipboard.setString(text);
    return true;
  } catch {
    return false;
  }
}
