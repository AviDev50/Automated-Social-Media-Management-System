import { Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

export class AppError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function handleError(res: Response, error: unknown) {
  if (error instanceof ZodError) {
    return res.status(400).json({ message: "Invalid input", errors: error.flatten().fieldErrors });
  }
  if (error instanceof AppError) {
    return res.status(error.status).json({ message: error.message });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return res.status(409).json({ message: "Email already registered" });
  }
  console.error(error);
  return res.status(500).json({ message: "Something went wrong" });
}