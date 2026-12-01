declare module 'unzipper' {
  import { Readable } from 'stream';

  export interface File {
    path: string;
    type: string;
    buffer(): Promise<Buffer>;
  }

  export interface Parser {
    [Symbol.asyncIterator](): AsyncIterator<File>;
  }

  export function parse(buffer: Buffer): Parser;
  export default {
    parse,
  };
}
