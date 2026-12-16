import type { Language } from "./languages";

export type Account = {
  id: string;
  name: string;
  role: "admin" | "student";
  language: Language | null;
};

export type Student = {
  id: string;
  name: string;
  email: string;
  language: Language;
  createdAt: string;
  lastLoginAt: string | null;
};
