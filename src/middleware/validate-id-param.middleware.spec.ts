import { NextFunction, Request, Response } from "express";
import { validateIdParam } from "./validate-id-param.middleware";

describe("validateIdParam", () => {
  const run = (value: string, name = "id") => {
    const next = jest.fn() as NextFunction;
    validateIdParam(name)(
      { params: { [name]: value } } as unknown as Request,
      {} as Response,
      next,
    );
    return next as jest.Mock;
  };

  it("meloloskan angka bulat positif", () => {
    expect(run("42")).toHaveBeenCalledWith();
  });

  it.each(["abc", "-1", "1.5", "", "1e3"])("menolak %p dengan 400", (v) => {
    const next = run(v);
    expect(next.mock.calls[0][0]).toMatchObject({ status: 400 });
  });

  it("menolak angka di atas batas int4 (kolom id PostgreSQL) dengan 400, bukan 500 dari DB", () => {
    expect(run("2147483647")).toHaveBeenCalledWith();
    expect(run("2147483648").mock.calls[0][0]).toMatchObject({ status: 400 });
    expect(run("99999999999").mock.calls[0][0]).toMatchObject({ status: 400 });
  });

  it("mendukung nama param selain id", () => {
    const next = run("x", "sessionId");
    expect(next.mock.calls[0][0].message).toContain("sessionId");
  });
});
