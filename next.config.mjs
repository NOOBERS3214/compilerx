/** @type {import('next').NextConfig} */
const config = {
  async redirects() {
    return [{
      source: "/",
      has: [{ type: "host", value: "127\\.0\\.0\\.1" }],
      destination: "https://compilerx-three.vercel.app/",
      permanent: false,
    }];
  },
};

export default config;
