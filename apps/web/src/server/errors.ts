/** Error yang aman ditampilkan ke pengguna (pesan bahasa Indonesia, tanpa detail internal). */
export class UserError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
