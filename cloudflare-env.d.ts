declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    CONNECTION_KEY?: string;
    BUCKET?: R2Bucket;
  }
}
