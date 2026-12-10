import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { getSessionFromRequest } from '@/lib/session';

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const sheetUrl = String(body?.sheetUrl || '').trim();
    const match = sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!match) {
      return NextResponse.json(
        { error: 'Invalid Google Sheet URL. Please paste a valid docs.google.com/spreadsheets/d/... link.' },
        { status: 400 }
      );
    }

    const sheetId = match[1];
    const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx`;
    const res = await fetch(exportUrl, { redirect: 'follow' });
    if (!res.ok) {
      return NextResponse.json(
        { error: 'Could not fetch Google Sheet. Make sure sharing is set to "Anyone with the link can view".' },
        { status: 400 }
      );
    }

    const buf = await res.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheets = wb.SheetNames.map((name) => ({
      name,
      rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' })
        .filter((r) => Array.isArray(r) && r.some((cell) => String(cell).trim() !== '')),
    }));

    return NextResponse.json({ ok: true, sheets });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch Google Sheet.' },
      { status: 500 }
    );
  }
}
