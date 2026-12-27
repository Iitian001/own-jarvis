/** The line to the running Office: a second, own process of server/tools/os/host.ps1, so that an Office with an open question never holds up the volume or the clock. On other systems there is none; tests and the stage put their own in. */
import { hostCommand, WindowsHost } from '../tools/os/os.ts';
import { answer, type Answer, type OfficeApp, type Op } from './ops.ts';

export interface OfficeLink { ask(app: OfficeApp, hwnd: number, ops: Op[], ms: number): Promise<Answer>; /** starts it before it is needed: that takes a second or two */ warm(): void; /** up within this time? */ within(ms: number): Promise<boolean>; close(): void }
/** The same words over any program that speaks them: PowerShell on the laptop, the stand-in on the stage. */
export class HostLink implements OfficeLink {
  private host: WindowsHost; constructor(host: WindowsHost) { this.host = host; }
  async ask(app: OfficeApp, hwnd: number, ops: Op[], ms: number): Promise<Answer> { return answer.parse(await this.host.ask('office', { app, hwnd, ops }, ms)); }
  warm(): void { this.host.warm(); } within(ms: number): Promise<boolean> { return this.host.within(ms); } close(): void { this.host.close(); }
}
let one: OfficeLink | undefined;
export const officeLink = (): OfficeLink | undefined => (one ??= process.platform === 'win32' ? new HostLink(new WindowsHost(hostCommand('-Office'))) : undefined);
/** TESTS AND THE STAGE ONLY. */
export const setOfficeLink = (l: OfficeLink | undefined): void => { one = l; };
export const closeOfficeLink = (): void => { one?.close(); one = undefined; };
