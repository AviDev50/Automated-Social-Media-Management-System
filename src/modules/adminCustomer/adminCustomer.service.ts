import { OrgStatus, Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/error.js";

const customerSelect = {
  id: true,
  name: true,
  status: true,
  rejectedReason: true,
  approvedAt: true,
  createdAt: true,
  memberships: {
    where: { role: "OWNER" },
    select: { user: { select: { id: true, name: true, email: true } } },
  },
} satisfies Prisma.OrganizationSelect;

export async function getAllCustomersService(page: number, limit: number, status?: OrgStatus) {
  const where = status ? { status } : {};
  const [customers, total] = await Promise.all([
    prisma.organization.findMany({
      where,
      select: customerSelect,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.organization.count({ where }),
  ]);
  return { customers, total };
}

export async function getCustomerByIdService(id: string) {
  const customer = await prisma.organization.findUnique({ where: { id }, select: customerSelect });
  if (!customer) throw new AppError(404, "Customer not found");
  return customer;
}

export async function updateCustomerService(id: string, data: { name?: string; email?: string }) {
  const customer = await getCustomerByIdService(id);
  const owner = customer.memberships[0]?.user;
  if (!owner) throw new AppError(404, "Customer not found");

  const emailChanged = data.email !== undefined && data.email !== owner.email;

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: owner.id }, data });
    if (data.name) await tx.organization.update({ where: { id }, data: { name: data.name } });
    // email badla to purane sessions band
    if (emailChanged) {
      await tx.refreshToken.updateMany({
        where: { userId: owner.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  });

  return getCustomerByIdService(id);
}

export async function changeCustomerStatusService(
  id: string,
  adminId: string,
  from: OrgStatus[],
  to: OrgStatus,
  reason?: string,
) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.organization.updateMany({
      where: { id, status: { in: from } },
      data: {
        status: to,
        rejectedReason: to === "REJECTED" ? (reason ?? null) : null,
        ...(to === "APPROVED" && { approvedById: adminId, approvedAt: new Date() }),
      },
    });
    if (count === 0) throw new AppError(409, "Customer not found or action not allowed in current status");

    await tx.approvalLog.create({ data: { organizationId: id, adminId, action: to, reason } });

    if (to === "SUSPENDED") {
      await tx.refreshToken.updateMany({
        where: { organizationId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  });

  return getCustomerByIdService(id);
}