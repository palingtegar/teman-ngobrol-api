import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  validate,
} from "class-validator";
import { ToBoolean, ToInt, ToIntList, ToList } from "./query-fields";

enum Color {
  RED = "RED",
  BLUE = "BLUE",
}

class Q {
  @IsOptional() @ToInt() @IsInt() n?: number;
  @IsOptional() @ToBoolean() @IsBoolean() b?: boolean;
  @IsOptional() @ToList() @IsEnum(Color, { each: true }) c?: Color[];
  @IsOptional() @ToIntList() @IsInt({ each: true }) ids?: number[];
}

const check = async (plain: Record<string, unknown>) => {
  const o = plainToInstance(Q, plain);
  return { o, errors: await validate(o) };
};

describe("query-fields", () => {
  it("ToInt: angka murni diterima; '12abc', '1.5', kosong, dan teks ditolak", async () => {
    expect((await check({ n: "12" })).o.n).toBe(12);
    expect((await check({ n: "-3" })).o.n).toBe(-3);
    for (const bad of ["12abc", "1.5", "", "abc", "1e3"]) {
      expect((await check({ n: bad })).errors.length).toBeGreaterThan(0);
    }
  });

  it("ToBoolean: hanya 'true' dan 'false'; 'foo' ditolak (bukan dianggap false)", async () => {
    expect((await check({ b: "true" })).o.b).toBe(true);
    expect((await check({ b: "false" })).o.b).toBe(false);
    expect((await check({ b: "foo" })).errors.length).toBeGreaterThan(0);
    expect((await check({ b: "1" })).errors.length).toBeGreaterThan(0);
  });

  it("ToList: koma dan parameter berulang digabung, spasi dipangkas, kosong dibuang", async () => {
    expect((await check({ c: "RED,BLUE" })).o.c).toEqual(["RED", "BLUE"]);
    expect((await check({ c: ["RED", "BLUE,RED"] })).o.c).toEqual([
      "RED",
      "BLUE",
      "RED",
    ]);
    expect((await check({ c: " RED , ,BLUE " })).o.c).toEqual(["RED", "BLUE"]);
    expect((await check({ c: "RED,GREEN" })).errors.length).toBeGreaterThan(0);
  });

  it("ToIntList: '1,2,3' menjadi angka; elemen bukan angka ditolak", async () => {
    expect((await check({ ids: "1,2,3" })).o.ids).toEqual([1, 2, 3]);
    expect((await check({ ids: "1,x" })).errors.length).toBeGreaterThan(0);
  });

  it("parameter tidak dikirim = tidak divalidasi", async () => {
    expect((await check({})).errors).toHaveLength(0);
  });
});
