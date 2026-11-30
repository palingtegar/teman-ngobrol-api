import { injectable } from "tsyringe";
import { Prisma } from "../../generated/prisma/client";
import { ApiError } from "../../utils/api-error";
import { buildOrderBy } from "../pagination/order-by";
import { PaginationService } from "../pagination/pagination.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  CreateAddressDTO,
  MAX_ADDRESS_BY_PURPOSE,
  UpdateAddressDTO,
} from "./dto/address.dto";
import { GetAddressesDTO } from "./dto/get-addresses.dto";

const addressInclude = {
  address: {
    include: {
      subdistrict: {
        include: {
          district: { include: { city: { include: { province: true } } } },
        },
      },
    },
  },
} satisfies Prisma.UserAddressInclude;
type UserAddressRow = Prisma.UserAddressGetPayload<{
  include: typeof addressInclude;
}>;

/** Koordinat opsional di Address; null tetap null (bukan 0). */
export const coord = (v: Prisma.Decimal | null) =>
  v === null ? null : Number(v);

export const toAddressView = (userAddress: UserAddressRow) => {
  const addr = userAddress.address;
  const sub = addr.subdistrict;
  const city = sub.district.city;
  return {
    id: userAddress.id,
    purpose: userAddress.purpose,
    label: userAddress.label,
    recipientName: userAddress.recipientName,
    recipientPhone: userAddress.recipientPhone,
    isDefault: userAddress.isDefault,
    street: addr.street,
    notes: addr.notes,
    postalCode: addr.postalCode,
    latitude: coord(addr.latitude),
    longitude: coord(addr.longitude),
    subdistrict: { id: sub.id, code: sub.code, name: sub.name },
    district: {
      id: sub.district.id,
      code: sub.district.code,
      name: sub.district.name,
    },
    city: { id: city.id, code: city.code, name: city.name, type: city.type },
    province: {
      id: city.province.id,
      code: city.province.code,
      name: city.province.name,
    },
    createdAt: userAddress.createdAt,
    updatedAt: userAddress.updatedAt,
  };
};

type AddressOrder = Prisma.UserAddressOrderByWithRelationInput;
const ADDRESS_SORT_COLUMNS: Record<
  string,
  (d: "asc" | "desc") => AddressOrder
> = {
  label: (d) => ({ label: d }),
  createdAt: (d) => ({ createdAt: d }),
  updatedAt: (d) => ({ updatedAt: d }),
};

/**
 * Buku alamat user (UserAddress + Address), opsional di profile management.
 * Maksimal 5 alamat aktif per user.
 */
@injectable()
export class AddressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paginationService: PaginationService,
  ) {}

  getAddresses = async (userId: number, dto: GetAddressesDTO) => {
    const { page, take, all, sortBy, sortOrder, purpose } = dto;
    const search = dto.search?.trim();

    const where: Prisma.UserAddressWhereInput = {
      userId,
      deletedAt: null,
      ...(purpose && { purpose }),
      ...(search && {
        OR: [
          { label: { contains: search, mode: "insensitive" } },
          { recipientName: { contains: search, mode: "insensitive" } },
          { address: { street: { contains: search, mode: "insensitive" } } },
        ],
      }),
    };

    const orderBy = buildOrderBy(
      ADDRESS_SORT_COLUMNS,
      sortBy,
      sortOrder,
      (d) => ({ id: d }),
      "createdAt",
    );

    const paginationArgs: { skip?: number; take?: number } = all
      ? {}
      : { skip: (page - 1) * take, take };

    const [addresses, count] = await Promise.all([
      this.prisma.userAddress.findMany({
        where,
        include: addressInclude,
        orderBy,
        ...paginationArgs,
      }),
      this.prisma.userAddress.count({ where }),
    ]);

    return {
      data: addresses.map(toAddressView),
      meta: this.paginationService.generateMeta({
        page,
        take: all ? count : take,
        count,
      }),
    };
  };

  getAddress = async (userId: number, id: number) => {
    const address = await this.prisma.userAddress.findFirst({
      where: { id, userId, deletedAt: null },
      include: addressInclude,
    });
    if (!address) throw new ApiError("address.notFound", 404);
    return toAddressView(address);
  };

  createAddress = async (userId: number, body: CreateAddressDTO) => {
    if ((body.latitude === undefined) !== (body.longitude === undefined)) {
      throw new ApiError("address.coordinatesPair", 400);
    }
    await this.assertSubdistrict(body.subdistrictId);

    const purpose = body.purpose ?? "DOMICILE";

    const created = await this.prisma.$transaction(async (tx) => {
      const samePurposeCount = await tx.userAddress.count({
        where: { userId, purpose, deletedAt: null },
      });
      if (samePurposeCount >= MAX_ADDRESS_BY_PURPOSE[purpose]) {
        throw new ApiError(
          purpose === "DOMICILE"
            ? "address.domicileLimitReached"
            : "address.shippingLimitReached",
          400,
        );
      }
      const makeDefault =
        purpose === "DOMICILE" || (body.isDefault ?? samePurposeCount === 0);
      if (makeDefault) {
        await tx.userAddress.updateMany({
          where: { userId, purpose, deletedAt: null, isDefault: true },
          data: { isDefault: false },
        });
      }
      const address = await tx.address.create({
        data: {
          street: body.street,
          notes: body.notes ?? null,
          postalCode: body.postalCode ?? null,
          subdistrictId: body.subdistrictId,
          latitude: body.latitude ?? null,
          longitude: body.longitude ?? null,
        },
        select: { id: true },
      });
      return tx.userAddress.create({
        data: {
          userId,
          addressId: address.id,
          purpose,
          label: body.label,
          recipientName: body.recipientName ?? null,
          recipientPhone: body.recipientPhone ?? null,
          isDefault: makeDefault,
        },
        include: addressInclude,
      });
    });
    return toAddressView(created);
  };

  updateAddress = async (
    userId: number,
    id: number,
    body: UpdateAddressDTO,
  ) => {
    if ((body.latitude === undefined) !== (body.longitude === undefined)) {
      throw new ApiError("address.coordinatesPair", 400);
    }
    if (body.subdistrictId !== undefined) {
      await this.assertSubdistrict(body.subdistrictId);
    }

    await this.prisma.$transaction(async (tx) => {
      const current = await tx.userAddress.findFirst({
        where: { id, userId, deletedAt: null },
        select: { id: true, addressId: true, purpose: true },
      });
      if (!current) throw new ApiError("address.notFound", 404);

      const nextPurpose = body.purpose ?? current.purpose;

      if (nextPurpose !== current.purpose) {
        const targetCount = await tx.userAddress.count({
          where: { userId, purpose: nextPurpose, deletedAt: null },
        });
        if (targetCount >= MAX_ADDRESS_BY_PURPOSE[nextPurpose]) {
          throw new ApiError(
            nextPurpose === "DOMICILE"
              ? "address.domicileLimitReached"
              : "address.shippingLimitReached",
            400,
          );
        }
      }

      if (body.isDefault === true) {
        await tx.userAddress.updateMany({
          where: {
            userId,
            purpose: nextPurpose,
            deletedAt: null,
            isDefault: true,
            NOT: { id },
          },
          data: { isDefault: false },
        });
      }

      await tx.userAddress.update({
        where: { id },
        data: {
          ...(body.purpose !== undefined && { purpose: body.purpose }),
          ...(body.label !== undefined && { label: body.label }),
          ...(body.recipientName !== undefined && {
            recipientName: body.recipientName,
          }),
          ...(body.recipientPhone !== undefined && {
            recipientPhone: body.recipientPhone,
          }),
          ...(body.isDefault !== undefined && { isDefault: body.isDefault }),
        },
      });

      const hasAddressUpdate =
        body.street !== undefined ||
        body.notes !== undefined ||
        body.postalCode !== undefined ||
        body.subdistrictId !== undefined ||
        body.latitude !== undefined ||
        body.longitude !== undefined;
      if (hasAddressUpdate) {
        await tx.address.update({
          where: { id: current.addressId },
          data: {
            ...(body.street !== undefined && { street: body.street }),
            ...(body.notes !== undefined && { notes: body.notes }),
            ...(body.postalCode !== undefined && {
              postalCode: body.postalCode,
            }),
            ...(body.subdistrictId !== undefined && {
              subdistrictId: body.subdistrictId,
            }),
            ...(body.latitude !== undefined && { latitude: body.latitude }),
            ...(body.longitude !== undefined && { longitude: body.longitude }),
          },
        });
      }
    });
    return this.getAddress(userId, id);
  };

  deleteAddress = async (userId: number, id: number) => {
    const { count } = await this.prisma.userAddress.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date(), isDefault: false },
    });
    if (count === 0) throw new ApiError("address.notFound", 404);
    return { id };
  };

  private assertSubdistrict = async (id: number) => {
    const subdistrict = await this.prisma.subdistrict.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!subdistrict) throw new ApiError("geo.subdistrictNotFound", 404);
  };
}
