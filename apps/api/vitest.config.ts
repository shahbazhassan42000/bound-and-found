import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/unit/**/*.spec.ts'],
    // Stand-ins, so the rules can be tested without a database or secrets.
    env: {
      DATABASE_URL: 'postgresql://nobody@localhost/none',
      BETTER_AUTH_SECRET: 'only-for-unit-tests-only-for-unit-tests',
      ADMIN_EMAIL: 'admin@example.com',
      APP_URL: 'https://books.example.com',
      AWS_ENDPOINT_URL_S3: 'https://storage.example.com',
      AWS_REGION: 'us-east-2',
      AWS_ACCESS_KEY_ID: 'test',
      AWS_SECRET_ACCESS_KEY: 'test',
      CLUB_TIMEZONE: 'Asia/Karachi',
      SMTP_HOST: '',
      SMTP_USER: '',
      SMTP_PASS: '',
    },
  },
});
