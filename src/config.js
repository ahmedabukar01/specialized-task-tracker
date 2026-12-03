// Reads settings from the .env file and checks the important ones.
import 'dotenv/config';

export const PORT = process.env.PORT || 3000;
export const JWT_SECRET = process.env.JWT_SECRET;
export const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error('JWT_SECRET is missing or too short. Add a long random value to .env (see .env.example).');
  process.exit(1);
}
