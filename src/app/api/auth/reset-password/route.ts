// src/app/api/auth/reset-password/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth/hash";
import { rateLimit } from "@/lib/rateLimit";
import { z } from "zod";

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Abre el enlace que te enviamos al correo."),
  password: z.string().min(8, "Mínimo 8 caracteres").max(128),
});

export async function POST(req: Request) {
  try {
    const limit = await rateLimit(req, {
      keyPrefix: "reset-password",
      windowMs: 15 * 60 * 1000,
      max: 10,
    });
    if (!limit.ok) {
      return NextResponse.json(
        { error: "Demasiados intentos. Espera unos minutos y vuelve a probar." },
        { status: 429 },
      );
    }

    const parseResult = resetPasswordSchema.safeParse(await req.json());
    if (!parseResult.success) {
      const error = parseResult.error.issues[0]?.message ?? "Revisa la contraseña que escribiste.";
      return NextResponse.json({ error }, { status: 400 });
    }
    const { token, password } = parseResult.data;

    if (!PASSWORD_REGEX.test(password)) {
      return NextResponse.json(
        { error: "La contraseña debe tener mínimo 8 caracteres, una mayúscula, una minúscula y un número" },
        { status: 400 },
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        passwordResetToken: token,
        passwordResetExpires: { gt: new Date() },
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Este enlace ya no sirve. Pide uno nuevo." },
        { status: 400 },
      );
    }

    const hashed = await hashPassword(password);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashed,
        passwordResetToken: null,
        passwordResetExpires: null,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[reset-password]", err);
    return NextResponse.json({ error: "No pudimos guardar tu contraseña. Intenta otra vez." }, { status: 500 });
  }
}
