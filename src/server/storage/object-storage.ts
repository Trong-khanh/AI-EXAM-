export interface ObjectStorage {
  put(key: string, data: Buffer): Promise<void>;
}

export interface ObjectReader {
  get(key: string): Promise<Buffer>;
}

// Khóa do server tạo (`userId/sha256.ext`), không nhận từ client. Kiểm tra lại để
// chặn path traversal nếu có ai gọi hàm này với khóa lạ.
const KEY_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f]{64}\.(pdf|docx|jpg|png)$/;

// `permanent`: thử lại cũng không khác (khoá sai quyền, file không còn), để job dừng ngay thay vì thử lại.
export class StorageError extends Error {
  readonly permanent: boolean;

  constructor(message: string, permanent: boolean) {
    super(message);
    this.permanent = permanent;
  }
}

export function assertStorageKey(key: string): void {
  if (!KEY_PATTERN.test(key)) {
    throw new Error(`Khóa lưu trữ không hợp lệ: ${key}`);
  }
}
