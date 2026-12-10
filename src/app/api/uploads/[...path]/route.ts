import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await params;
    if (!segments || segments.length === 0) {
      return NextResponse.json({ error: "Arquivo não encontrado" }, { status: 404 });
    }

    const baseDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./public/uploads");
    const filePath = path.resolve(baseDir, ...segments);

    if (!filePath.startsWith(baseDir + path.sep)) {
      return NextResponse.json({ error: "Caminho inválido" }, { status: 400 });
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext];
    if (!contentType) {
      return NextResponse.json({ error: "Tipo de arquivo não permitido" }, { status: 403 });
    }

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "Arquivo não encontrado" }, { status: 404 });
    }

    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) {
      return NextResponse.json({ error: "Arquivo não encontrado" }, { status: 404 });
    }

    const fileBuffer = await fs.promises.readFile(filePath);
    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
    };

    if (ext === ".svg") {
      headers["Content-Security-Policy"] = "sandbox";
    }

    return new NextResponse(new Uint8Array(fileBuffer), { headers });
  } catch (error: any) {
    console.error("[GET /api/uploads/[...path]]", error);
    return NextResponse.json({ error: "Erro ao carregar arquivo" }, { status: 500 });
  }
}
