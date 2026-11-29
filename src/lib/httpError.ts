/**
 * HTTP hatası: status kodu + makine tarafından okunabilir hata kodu + insan mesajı.
 * errorHandler middleware'i bu sınıfı tanır ve standart formatta döner:
 * { "error": { "code": "...", "message": "..." } }
 */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}
