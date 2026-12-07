import type { Language } from '../contexts/LanguageContext';

export interface BilingualMessage {
  en: string;
  vi: string;
}

export const msg = (en: string, vi: string): BilingualMessage => ({ en, vi });

export function readActiveLanguage(): Language {
  try {
    return localStorage.getItem('zkpqc_language') === 'vi' ? 'vi' : 'en';
  } catch {
    return 'en';
  }
}

export function resolveMsg(message: BilingualMessage | null | undefined, lang: Language): string {
  if (!message) return '';
  return lang === 'en' ? message.en : message.vi;
}

/**
 * Translates any technical JS / WebCrypto / Axios / FastAPI error into a short,
 * plain-language bilingual message suitable for non-technical end users.
 * Never exposes raw exception class names, stack fragments, or HTTP status codes.
 */
export function toFriendlyError(
  err: unknown,
  context: 'general' | 'auth' | 'decrypt' | 'encrypt' | 'upload' | 'drop' | 'key' = 'general'
): BilingualMessage {
  const anyErr = err as any;
  const status: number | undefined = anyErr?.response?.status;
  const detail: string = String(
    anyErr?.response?.data?.detail ||
      anyErr?.response?.data?.message ||
      anyErr?.message ||
      ''
  ).trim();
  const lower = detail.toLowerCase();

  // 1. Network / Server unreachable
  if (
    anyErr?.code === 'ERR_NETWORK' ||
    lower.includes('network error') ||
    lower.includes('failed to fetch') ||
    lower.includes('econnrefused')
  ) {
    return msg(
      'Cannot connect to the server. Please check your connection and try again.',
      'Không kết nối được tới máy chủ. Vui lòng kiểm tra mạng rồi thử lại.'
    );
  }

  // 2. HTTP status-based mapping (clear, non-IT language)
  if (status === 413 || lower.includes('exceeds limit') || lower.includes('too large')) {
    return msg(
      'File is too large for this action. Please choose a smaller file.',
      'Tệp quá lớn so với giới hạn cho phép. Vui lòng chọn tệp nhỏ hơn.'
    );
  }

  if (status === 429 || lower.includes('rate limit') || lower.includes('tạm khóa') || lower.includes('quá 5 lần')) {
    return msg(
      'Too many attempts. Please wait a few minutes and try again.',
      'Bạn thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.'
    );
  }

  if (status === 410 || lower.includes('self-destructed') || lower.includes('burned') || lower.includes('expired')) {
    return msg(
      'This link has expired or was already opened and deleted.',
      'Đường link này đã hết hạn hoặc đã tự hủy sau lượt mở trước.'
    );
  }

  if (status === 409 || lower.includes('already in use') || lower.includes('already exists') || lower.includes('đã tồn tại')) {
    return msg(
      'This email or account is already registered.',
      'Email hoặc tài khoản này đã được sử dụng.'
    );
  }

  if (status === 404) {
    if (context === 'auth') {
      return msg(
        'Account not found. Please check your email address.',
        'Không tìm thấy tài khoản. Vui lòng kiểm tra lại email.'
      );
    }
    if (context === 'drop') {
      return msg(
        'This link does not exist or has already been removed.',
        'Đường link này không tồn tại hoặc đã bị xóa.'
      );
    }
    return msg(
      'The requested item could not be found.',
      'Không tìm thấy tệp hoặc dữ liệu yêu cầu.'
    );
  }

  if (status === 401) {
    if (lower.includes('otp')) {
      return msg(
        'Incorrect verification code. Please check and try again.',
        'Mã xác thực không đúng. Vui lòng kiểm tra lại.'
      );
    }
    if (lower.includes('revoked') || lower.includes('session') || lower.includes('credentials')) {
      return msg(
        'Your session has expired. Please sign in again.',
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
      );
    }
    return msg(
      'Incorrect email or password. Please try again.',
      'Email hoặc mật khẩu chưa đúng. Vui lòng thử lại.'
    );
  }

  if (status === 400 && lower.includes('maximum number of submissions')) {
    return msg(
      'This receive link has reached its file limit.',
      'Link nhận này đã đủ số lượng tệp cho phép.'
    );
  }

  if (status && status >= 500) {
    return msg(
      'The server encountered an issue. Please try again shortly.',
      'Máy chủ đang gặp sự cố tạm thời. Vui lòng thử lại sau.'
    );
  }

  // 3. Crypto / Key / Decryption errors (translate WebCrypto & noble exceptions)
  if (
    context === 'decrypt' ||
    lower.includes('operationerror') ||
    lower.includes('wrong password') ||
    lower.includes('sai mật khẩu') ||
    lower.includes('authentication tag') ||
    lower.includes('aead') ||
    lower.includes('hmac') ||
    lower.includes('integrity') ||
    lower.includes('unwrap') ||
    lower.includes('decapsulate') ||
    lower.includes('mac mismatch') ||
    lower.includes('invalid tag') ||
    lower.includes('corrupted')
  ) {
    return msg(
      'Wrong password/key or the file has been modified.',
      'Sai mật khẩu/khóa giải mã hoặc tệp đã bị chỉnh sửa.'
    );
  }

  if (
    context === 'key' ||
    lower.includes('atob') ||
    lower.includes('base64') ||
    lower.includes('public key') ||
    lower.includes('private key') ||
    lower.includes('invalid key') ||
    lower.includes('key length') ||
    lower.includes('dataerror') ||
    lower.includes('invalidcharactererror')
  ) {
    return msg(
      'The key format is invalid. Please paste the full key and check the key type.',
      'Định dạng khóa chưa đúng. Hãy dán đầy đủ chuỗi khóa và kiểm tra đúng loại khóa.'
    );
  }

  if (lower.includes('not a valid .zkenc') || lower.includes('magic') || lower.includes('header')) {
    return msg(
      'This file is not a supported encrypted file (.zkenc).',
      'Tệp này không đúng định dạng tệp mã hóa (.zkenc).'
    );
  }

  // 4. Context-specific clean fallbacks (never dump raw JS/Python stack text)
  switch (context) {
    case 'auth':
      return msg(
        'Could not complete sign-in. Please check your details and try again.',
        'Không thể hoàn tất đăng nhập. Vui lòng kiểm tra thông tin và thử lại.'
      );
    case 'encrypt':
      return msg(
        'Could not encrypt this file. Please try again.',
        'Không thể mã hóa tệp này. Vui lòng thử lại.'
      );
    case 'upload':
      return msg(
        'Could not upload this file. Please try again.',
        'Không thể tải tệp lên. Vui lòng thử lại.'
      );
    case 'drop':
      return msg(
        'Could not open this secret link. Please check the link and try again.',
        'Không thể mở đường link bí mật này. Vui lòng kiểm tra lại link.'
      );
    default:
      return msg(
        'Something went wrong. Please try again.',
        'Đã có lỗi xảy ra. Vui lòng thử lại.'
      );
  }
}
