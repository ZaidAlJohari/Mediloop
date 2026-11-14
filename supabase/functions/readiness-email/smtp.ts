// Minimal SMTP client for Gmail over implicit TLS (smtp.gmail.com:465): EHLO, AUTH PLAIN, MAIL/RCPT/
// DATA, RSET, QUIT. No dependencies. The connection is injected (Deno.connectTls in production, a
// scripted fake in tests). Errors carry only the SMTP reply code, never commands or credentials.
export type Conn = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array>; close(): void };
export class SmtpError extends Error {
  constructor(public stage: string, public code: number) { super(`smtp ${stage} failed (${code})`); this.name = 'SmtpError'; }
  /** 5xx on a single message (e.g. bad recipient): the session can continue after RSET. */
  get permanent() { return this.code >= 500 && this.code < 600 && (this.stage === 'rcpt' || this.stage === 'data_end' || this.stage === 'mail'); }
}
const enc = new TextEncoder(), dec = new TextDecoder();
function b64(text: string) { let bin = ''; for (const b of enc.encode(text)) bin += String.fromCharCode(b); return btoa(bin); }

export class SmtpSession {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private buffer = '';
  constructor(private conn: Conn, private timeoutMs = 30000) {
    this.reader = conn.readable.getReader(); this.writer = conn.writable.getWriter();
  }
  private async line(): Promise<string> {
    for (;;) {
      const i = this.buffer.indexOf('\r\n');
      if (i >= 0) { const l = this.buffer.slice(0, i); this.buffer = this.buffer.slice(i + 2); return l; }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const chunk = await Promise.race([
        this.reader.read(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SmtpError('timeout', 0)), this.timeoutMs); }),
      ]).finally(() => clearTimeout(timer));
      if (chunk.done) throw new SmtpError('closed', 0);
      this.buffer += dec.decode(chunk.value, { stream: true });
      if (this.buffer.length > 64 * 1024) throw new SmtpError('reply_too_long', 0);
    }
  }
  /** One (possibly multi-line "250-...") reply; returns its code. */
  private async reply(stage: string, expect: number[]): Promise<number> {
    for (;;) {
      const l = await this.line();
      const code = Number(l.slice(0, 3));
      if (!/^\d{3}$/.test(l.slice(0, 3))) throw new SmtpError(stage, 0);
      if (l[3] === '-') continue;
      if (!expect.includes(code)) throw new SmtpError(stage, code);
      return code;
    }
  }
  private async write(text: string) { await this.writer.write(enc.encode(text)); }
  private async command(text: string, stage: string, expect: number[]) {
    if (/[\r\n]/.test(text)) throw new SmtpError(stage, 0); // no command injection
    await this.write(text + '\r\n');
    return this.reply(stage, expect);
  }
  async open(user: string, password: string, ehloName = 'mediloop.expo.app') {
    await this.reply('greeting', [220]);
    await this.command('EHLO ' + ehloName, 'ehlo', [250]);
    await this.command('AUTH PLAIN ' + b64('\0' + user + '\0' + password), 'auth', [235]);
  }
  /** `data` is a complete RFC 5322 message with CRLF line endings. */
  async send(from: string, to: string, data: string) {
    if (!/^[\x21-\x7e]+$/.test(from) || !/^[\x21-\x7e]+$/.test(to) || /[<>]/.test(from + to)) throw new SmtpError('address', 0);
    await this.command(`MAIL FROM:<${from}>`, 'mail', [250]);
    await this.command(`RCPT TO:<${to}>`, 'rcpt', [250, 251]);
    await this.command('DATA', 'data', [354]);
    const body = data.replace(/\r?\n/g, '\r\n').split('\r\n').map(l => l.startsWith('.') ? '.' + l : l).join('\r\n');
    await this.write(body + '\r\n.\r\n');
    await this.reply('data_end', [250]);
  }
  async reset() { await this.command('RSET', 'rset', [250]); }
  async quit() {
    try { await this.command('QUIT', 'quit', [221]); } catch { /* closing anyway */ }
    try { this.conn.close(); } catch { /* already closed */ }
  }
  abort() { try { this.conn.close(); } catch { /* already closed */ } }
}
