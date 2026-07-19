/** @type {import('next').NextConfig} */
const nextConfig = {
  // "standalone" produce .next/standalone con server.js e le sole dipendenze
  // necessarie: è ciò che copiamo nell'immagine Docker finale.
  output: 'standalone',
  serverExternalPackages: ['pg'],
};

export default nextConfig;
