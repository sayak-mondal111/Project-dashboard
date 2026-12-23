/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['mysql2', 'pg', 'imapflow', 'mailparser', 'nodemailer'],
};

export default nextConfig;
