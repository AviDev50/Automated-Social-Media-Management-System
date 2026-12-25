import { Request, Response } from "express";
import { OrgStatus } from "@prisma/client";
import { z } from "zod";
import * as adminCustomerService from "./adminCustomer.service.js";
import { handleError } from "../../utils/error.js";

const listSchema = z.object({
  status: z.nativeEnum(OrgStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().email().max(190),
  })
  .partial()
  .refine((data) => data.name || data.email, { message: "Nothing to update" });

const rejectSchema = z.object({ reason: z.string().trim().max(190).optional() });
const statusSchema = z.object({ status: z.enum(["APPROVED", "SUSPENDED"]) });

export async function getAllCustomers(req: Request, res: Response) {
  try {
    const { status, page, limit } = listSchema.parse(req.query);
    const { customers, total } = await adminCustomerService.getAllCustomersService(page, limit, status);
    return res.status(200).json({ data: customers, meta: { page, limit, total } });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getCustomerById(req: Request, res: Response) {
  try {
    const customer = await adminCustomerService.getCustomerByIdService(req.params.id as string);
    return res.status(200).json({ data: customer });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateCustomer(req: Request, res: Response) {
  try {
    const data = updateSchema.parse(req.body);
    const customer = await adminCustomerService.updateCustomerService(req.params.id as string, data);
    return res.status(200).json({ message: "Customer updated", data: customer });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function approveCustomer(req: Request, res: Response) {
  try {
    const customer = await adminCustomerService.changeCustomerStatusService(
      req.params.id as string, req.auth!.userId, ["PENDING", "REJECTED"], "APPROVED",
    );
    return res.status(200).json({ message: "Customer approved", data: customer });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function rejectCustomer(req: Request, res: Response) {
  try {
    const { reason } = rejectSchema.parse(req.body ?? {});
    const customer = await adminCustomerService.changeCustomerStatusService(
      req.params.id as string, req.auth!.userId, ["PENDING"], "REJECTED", reason,
    );
    return res.status(200).json({ message: "Customer rejected", data: customer });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateCustomerStatus(req: Request, res: Response) {
  try {
    const { status } = statusSchema.parse(req.body);
    const from: OrgStatus = status === "SUSPENDED" ? "APPROVED" : "SUSPENDED";
    const customer = await adminCustomerService.changeCustomerStatusService(
      req.params.id as string, req.auth!.userId, [from], status,
    );
    return res.status(200).json({ message: "Status updated", data: customer });
  } catch (error) {
    return handleError(res, error);
  }
}