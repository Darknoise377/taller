import { NextResponse } from "next/server";
import cloudinary from "@/lib/cloudinary";
import { rateLimit } from "@/lib/rateLimit";

type CloudinaryUploadResult = {
  secure_url: string;
  public_id: string;
};

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime" // Formato de Apple .mov
]);
const MAX_FILE_SIZE = 50 * 1024 * 1024; // Aumentado a 50 MB para permitir videos cortos

// Magic bytes for allowed image formats
const MAGIC_BYTES: [string, number[]][] = [
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47]],
  ["image/webp", [0x52, 0x49, 0x46, 0x46]], // RIFF
  ["image/gif", [0x47, 0x49, 0x46]],
];

function validateMagicBytes(buffer: Buffer, declaredType: string): boolean {
  const entry = MAGIC_BYTES.find(([type]) => type === declaredType);
  if (!entry) return false;
  const [, expected] = entry;
  for (let i = 0; i < expected.length; i++) {
    if (buffer[i] !== expected[i]) return false;
  }
  return true;
}

export async function POST(req: Request) {
  try {
    // Only an administrator gets here, and a part can have many photos: the stricter cap would refuse the sixth.
    const limit = await rateLimit(req, { keyPrefix: 'upload', windowMs: 5 * 60 * 1000, max: 30, relaxed: true });
    if (!limit.ok) {
      return NextResponse.json(
        { error: "Subiste muchas fotos seguidas. Espera unos minutos y sigue con las demás." },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds ?? 60) } }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json(
        { error: "No llegó ningún archivo. Elígelo otra vez." },
        { status: 400 }
      );
    }

    // Validate MIME type
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Ese archivo no sirve. Usa una foto JPG, PNG o WebP, o un video MP4." },
        { status: 400 }
      );
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "El archivo pesa más de 50 MB." },
        { status: 400 }
      );
    }

    // Convertir el archivo en buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Validate magic bytes solo para imágenes, ignoramos videos para simplificar por ahora
        if (file.type.startsWith('image/') && !validateMagicBytes(buffer, file.type)) {
          return NextResponse.json(
            { error: "No pudimos leer esa foto. Ábrela, guárdala otra vez como JPG y súbela de nuevo." },
            { status: 400 }
          );
        }

    // Intentamos subir a Cloudinary. Si tienes un upload preset configurado y
    // lo defines en `CLOUDINARY_UPLOAD_PRESET`, lo usaremos; si no, subimos
    // autenticados desde el servidor (no requiere preset).
    const presetFromEnv = process.env.CLOUDINARY_UPLOAD_PRESET?.trim();

    const doUpload = (options: Record<string, unknown>) =>
      new Promise<CloudinaryUploadResult>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(options, (error: unknown, result: unknown) => {
          if (error) return reject(error);
          const maybe = result as unknown;
          if (
            maybe &&
            typeof maybe === "object" &&
            "secure_url" in maybe &&
            "public_id" in maybe
          ) {
            const r = maybe as { secure_url: unknown; public_id: unknown };
            if (typeof r.secure_url === "string" && typeof r.public_id === "string") {
              resolve({ secure_url: r.secure_url, public_id: r.public_id });
              return;
            }
          }
          reject(new Error("Sin respuesta de Cloudinary"));
        });
        uploadStream.end(buffer);
      });

    // Informamos a Cloudinary que puede ser video o imagen
        let uploadResult: CloudinaryUploadResult;
        const baseOptions = { 
          resource_type: "auto", // CLAVE PARA VIDEOS
          folder: process.env.CLOUDINARY_UPLOAD_FOLDER ?? "onelike" 
        };
        const tryOptions = presetFromEnv ? { upload_preset: presetFromEnv, ...baseOptions } : baseOptions;

    try {
      uploadResult = await doUpload(tryOptions);
    } catch (err: unknown) {
      // Si el preset está configurado pero no existe en la cuenta, reintentamos
      // haciendo una subida autenticada (si las credenciales están disponibles).
      const errObj = err as { message?: string; http_code?: number } | undefined;
      const presetError = Boolean(
        errObj &&
          (errObj.message === 'Upload preset not found' || errObj.message?.includes('Upload preset not found') || errObj.http_code === 400)
      );
      const hasCredentials = Boolean(process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET && process.env.CLOUDINARY_CLOUD_NAME);
      if (presetError && presetFromEnv && hasCredentials) {
        try {
          uploadResult = await doUpload({ folder: process.env.CLOUDINARY_UPLOAD_FOLDER ?? "onelike" });
        } catch (err2) {
          throw err2;
        }
      } else {
        throw err;
      }
    }

    // ✅ Devuelve secure_url como espera el frontend
    return NextResponse.json({
      secure_url: uploadResult.secure_url,
      public_id: uploadResult.public_id,
    });
  } catch (error: unknown) {
    console.error("Error subiendo imagen:", error);
    return NextResponse.json({ error: "No se pudo subir el archivo. Intenta otra vez." }, { status: 500 });
  }
}

