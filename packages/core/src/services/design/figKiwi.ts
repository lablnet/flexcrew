import * as zlib from 'zlib';
import type { DesignArtboard, DesignDocument, DesignElement, DesignElementType } from '../../types/design.js';

const FIG_KIWI_MAGIC = 'fig-kiwi';
const FIG_KIWI_VERSION = 22;

/** Growable little-endian binary writer for Kiwi wire format. */
class KiwiByteBuffer {
  private buf: number[] = [];

  writeByte(b: number): void {
    this.buf.push(b & 0xff);
  }

  writeBytes(bytes: Uint8Array): void {
    for (let i = 0; i < bytes.length; i++) {
      this.buf.push(bytes[i]);
    }
  }

  writeVarUint(value: number): void {
    let v = value >>> 0;
    do {
      let byte = v & 0x7f;
      v >>>= 7;
      if (v !== 0) byte |= 0x80;
      this.writeByte(byte);
    } while (v !== 0);
  }

  writeVarFloat(value: number): void {
    const f32 = new DataView(new ArrayBuffer(4));
    f32.setFloat32(0, value, true);
    const bits = f32.getUint32(0, true);
    // Kiwi encodes floats by rotating sign/exponent to move trailing zero mantissa bits to LSB
    const rotated = (bits >>> 23) | (bits << 9);
    this.writeVarUint(rotated >>> 0);
  }

  writeString(str: string): void {
    const utf8 = Buffer.from(str, 'utf8');
    this.writeBytes(utf8);
    this.writeByte(0);
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

// Kiwi schema definition kinds: 0 = ENUM, 1 = STRUCT, 2 = MESSAGE
const KIND_ENUM = 0;
const KIND_STRUCT = 1;
const KIND_MESSAGE = 2;

// Kiwi built-in negative type IDs
const TYPE_BOOL = -1;
const TYPE_UINT = -3;
const TYPE_FLOAT = -4;
const TYPE_STRING = -5;

interface SchemaField {
  name: string;
  type: number;
  isArray: boolean;
  value: number;
}

interface SchemaDef {
  name: string;
  kind: number;
  fields: SchemaField[];
}

// Definition indices
const DEF_NODE_TYPE = 0;
const DEF_PAINT_TYPE = 1;
const DEF_GUID = 2;
const DEF_COLOR = 3;
const DEF_VECTOR = 4;
const DEF_MATRIX = 5;
const DEF_PARENT_INDEX = 6;
const DEF_PAINT = 7;
const DEF_NODE_CHANGE = 8;
const DEF_MESSAGE = 9;

const FIG_SCHEMA: SchemaDef[] = [
  {
    name: 'NodeType',
    kind: KIND_ENUM,
    fields: [
      { name: 'NONE', type: 0, isArray: false, value: 0 },
      { name: 'DOCUMENT', type: 0, isArray: false, value: 1 },
      { name: 'CANVAS', type: 0, isArray: false, value: 2 },
      { name: 'GROUP', type: 0, isArray: false, value: 3 },
      { name: 'FRAME', type: 0, isArray: false, value: 4 },
      { name: 'RECTANGLE', type: 0, isArray: false, value: 7 },
      { name: 'ROUNDED_RECTANGLE', type: 0, isArray: false, value: 8 },
      { name: 'ELLIPSE', type: 0, isArray: false, value: 9 },
      { name: 'LINE', type: 0, isArray: false, value: 11 },
      { name: 'TEXT', type: 0, isArray: false, value: 13 },
    ],
  },
  {
    name: 'PaintType',
    kind: KIND_ENUM,
    fields: [
      { name: 'SOLID', type: 0, isArray: false, value: 0 },
    ],
  },
  {
    name: 'GUID',
    kind: KIND_STRUCT,
    fields: [
      { name: 'sessionID', type: TYPE_UINT, isArray: false, value: 1 },
      { name: 'localID', type: TYPE_UINT, isArray: false, value: 2 },
    ],
  },
  {
    name: 'Color',
    kind: KIND_STRUCT,
    fields: [
      { name: 'r', type: TYPE_FLOAT, isArray: false, value: 1 },
      { name: 'g', type: TYPE_FLOAT, isArray: false, value: 2 },
      { name: 'b', type: TYPE_FLOAT, isArray: false, value: 3 },
      { name: 'a', type: TYPE_FLOAT, isArray: false, value: 4 },
    ],
  },
  {
    name: 'Vector',
    kind: KIND_STRUCT,
    fields: [
      { name: 'x', type: TYPE_FLOAT, isArray: false, value: 1 },
      { name: 'y', type: TYPE_FLOAT, isArray: false, value: 2 },
    ],
  },
  {
    name: 'Matrix',
    kind: KIND_STRUCT,
    fields: [
      { name: 'm00', type: TYPE_FLOAT, isArray: false, value: 1 },
      { name: 'm01', type: TYPE_FLOAT, isArray: false, value: 2 },
      { name: 'm02', type: TYPE_FLOAT, isArray: false, value: 3 },
      { name: 'm10', type: TYPE_FLOAT, isArray: false, value: 4 },
      { name: 'm11', type: TYPE_FLOAT, isArray: false, value: 5 },
      { name: 'm12', type: TYPE_FLOAT, isArray: false, value: 6 },
    ],
  },
  {
    name: 'ParentIndex',
    kind: KIND_STRUCT,
    fields: [
      { name: 'guid', type: DEF_GUID, isArray: false, value: 1 },
      { name: 'position', type: TYPE_STRING, isArray: false, value: 2 },
    ],
  },
  {
    name: 'Paint',
    kind: KIND_MESSAGE,
    fields: [
      { name: 'type', type: DEF_PAINT_TYPE, isArray: false, value: 1 },
      { name: 'color', type: DEF_COLOR, isArray: false, value: 2 },
      { name: 'opacity', type: TYPE_FLOAT, isArray: false, value: 3 },
      { name: 'visible', type: TYPE_BOOL, isArray: false, value: 4 },
    ],
  },
  {
    name: 'NodeChange',
    kind: KIND_MESSAGE,
    fields: [
      { name: 'guid', type: DEF_GUID, isArray: false, value: 1 },
      { name: 'parentIndex', type: DEF_PARENT_INDEX, isArray: false, value: 2 },
      { name: 'type', type: DEF_NODE_TYPE, isArray: false, value: 3 },
      { name: 'name', type: TYPE_STRING, isArray: false, value: 4 },
      { name: 'visible', type: TYPE_BOOL, isArray: false, value: 5 },
      { name: 'opacity', type: TYPE_FLOAT, isArray: false, value: 6 },
      { name: 'size', type: DEF_VECTOR, isArray: false, value: 7 },
      { name: 'transform', type: DEF_MATRIX, isArray: false, value: 8 },
      { name: 'fillPaints', type: DEF_PAINT, isArray: true, value: 9 },
      { name: 'strokePaints', type: DEF_PAINT, isArray: true, value: 10 },
      { name: 'strokeWeight', type: TYPE_FLOAT, isArray: false, value: 11 },
      { name: 'cornerRadius', type: TYPE_FLOAT, isArray: false, value: 12 },
      { name: 'characters', type: TYPE_STRING, isArray: false, value: 13 },
      { name: 'fontSize', type: TYPE_FLOAT, isArray: false, value: 14 },
      { name: 'clipsContent', type: TYPE_BOOL, isArray: false, value: 15 },
    ],
  },
  {
    name: 'Message',
    kind: KIND_MESSAGE,
    fields: [
      { name: 'sessionID', type: TYPE_UINT, isArray: false, value: 1 },
      { name: 'ackID', type: TYPE_UINT, isArray: false, value: 2 },
      { name: 'nodeChanges', type: DEF_NODE_CHANGE, isArray: true, value: 3 },
    ],
  },
];

function encodeBinarySchema(defs: SchemaDef[]): Uint8Array {
  const bb = new KiwiByteBuffer();
  bb.writeVarUint(defs.length);
  for (const def of defs) {
    bb.writeString(def.name);
    bb.writeByte(def.kind);
    bb.writeVarUint(def.fields.length);
    for (const f of def.fields) {
      bb.writeString(f.name);
      // Kiwi encodes built-in negative type IDs using ZigZag or raw 32-bit int; Kiwi uses varint of (type << 1) ^ (type >> 31)
      const zigzag = ((f.type << 1) ^ (f.type >> 31)) >>> 0;
      bb.writeVarUint(zigzag);
      bb.writeByte(f.isArray ? 1 : 0);
      bb.writeVarUint(f.value);
    }
  }
  return bb.toUint8Array();
}

function parseHexRgba(hex?: string, fallback = '#6366f1'): { r: number; g: number; b: number; a: number } {
  const clean = (hex && hex !== 'none' ? hex : fallback).replace('#', '');
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16) / 255,
      g: parseInt(clean.slice(2, 4), 16) / 255,
      b: parseInt(clean.slice(4, 6), 16) / 255,
      a: 1,
    };
  }
  return { r: 0.39, g: 0.4, b: 0.95, a: 1 };
}

function mapElementNodeType(type: DesignElementType, hasRadius: boolean): number {
  switch (type) {
    case 'frame':
      return 4; // FRAME
    case 'group':
      return 3; // GROUP
    case 'ellipse':
      return 9; // ELLIPSE
    case 'line':
    case 'divider':
      return 11; // LINE
    case 'text':
      return 13; // TEXT
    default:
      return hasRadius ? 8 : 7; // ROUNDED_RECTANGLE : RECTANGLE
  }
}

interface NodeChangeInput {
  localID: number;
  parentLocalID?: number;
  position?: string;
  type: number;
  name: string;
  visible?: boolean;
  opacity?: number;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  fillHex?: string;
  strokeHex?: string;
  strokeWeight?: number;
  cornerRadius?: number;
  characters?: string;
  fontSize?: number;
  clipsContent?: boolean;
}

function writePaint(bb: KiwiByteBuffer, hex: string): void {
  const c = parseHexRgba(hex);
  bb.writeVarUint(1); bb.writeVarUint(0); // type: SOLID
  bb.writeVarUint(2); bb.writeVarFloat(c.r); bb.writeVarFloat(c.g); bb.writeVarFloat(c.b); bb.writeVarFloat(c.a);
  bb.writeVarUint(3); bb.writeVarFloat(1); // opacity
  bb.writeVarUint(4); bb.writeByte(1); // visible
  bb.writeVarUint(0); // end Paint message
}

function writeNodeChange(bb: KiwiByteBuffer, node: NodeChangeInput): void {
  bb.writeVarUint(1); bb.writeVarUint(1); bb.writeVarUint(node.localID); // guid
  if (node.parentLocalID !== undefined) {
    bb.writeVarUint(2);
    bb.writeVarUint(1);
    bb.writeVarUint(node.parentLocalID);
    bb.writeString(node.position ?? '!');
  }
  bb.writeVarUint(3); bb.writeVarUint(node.type);
  bb.writeVarUint(4); bb.writeString(node.name);
  bb.writeVarUint(5); bb.writeByte(node.visible === false ? 0 : 1);
  if (node.opacity !== undefined) {
    bb.writeVarUint(6); bb.writeVarFloat(node.opacity);
  }
  if (node.width !== undefined && node.height !== undefined) {
    bb.writeVarUint(7); bb.writeVarFloat(node.width); bb.writeVarFloat(node.height);
  }
  if (node.x !== undefined && node.y !== undefined) {
    bb.writeVarUint(8);
    bb.writeVarFloat(1); bb.writeVarFloat(0); bb.writeVarFloat(node.x);
    bb.writeVarFloat(0); bb.writeVarFloat(1); bb.writeVarFloat(node.y);
  }
  if (node.fillHex && node.fillHex !== 'none') {
    bb.writeVarUint(9);
    bb.writeVarUint(1);
    writePaint(bb, node.fillHex);
  }
  if (node.strokeHex && node.strokeHex !== 'none') {
    bb.writeVarUint(10);
    bb.writeVarUint(1);
    writePaint(bb, node.strokeHex);
  }
  if (node.strokeWeight !== undefined) {
    bb.writeVarUint(11); bb.writeVarFloat(node.strokeWeight);
  }
  if (node.cornerRadius !== undefined) {
    bb.writeVarUint(12); bb.writeVarFloat(node.cornerRadius);
  }
  if (node.characters !== undefined) {
    bb.writeVarUint(13); bb.writeString(node.characters);
  }
  if (node.fontSize !== undefined) {
    bb.writeVarUint(14); bb.writeVarFloat(node.fontSize);
  }
  if (node.clipsContent !== undefined) {
    bb.writeVarUint(15); bb.writeByte(node.clipsContent ? 1 : 0);
  }
  bb.writeVarUint(0); // end NodeChange
}

function collectNodes(doc: DesignDocument): NodeChangeInput[] {
  const nodes: NodeChangeInput[] = [];
  let nextId = 1;

  // Root DOCUMENT (1) and CANVAS (2)
  const docId = nextId++;
  nodes.push({ localID: docId, type: 1, name: doc.name });

  const canvasId = nextId++;
  nodes.push({ localID: canvasId, parentLocalID: docId, position: '!', type: 2, name: 'Page 1' });

  doc.artboards.forEach((ab: DesignArtboard, abIndex: number) => {
    const frameId = nextId++;
    nodes.push({
      localID: frameId,
      parentLocalID: canvasId,
      position: String.fromCharCode(33 + (abIndex % 90)),
      type: 4, // FRAME
      name: ab.name,
      width: ab.width,
      height: ab.height,
      x: abIndex * (ab.width + 100),
      y: 0,
      fillHex: ab.background,
      clipsContent: true,
    });

    const idMap = new Map<string, number>();
    for (const el of ab.elements) {
      idMap.set(el.id, nextId++);
    }

    ab.elements.forEach((el: DesignElement, elIndex: number) => {
      const localID = idMap.get(el.id)!;
      const parentLocalID = el.parentId ? (idMap.get(el.parentId) ?? frameId) : frameId;
      nodes.push({
        localID,
        parentLocalID,
        position: String.fromCharCode(33 + (elIndex % 90)),
        type: mapElementNodeType(el.type, Boolean(el.borderRadius)),
        name: el.name ?? el.type,
        visible: el.visible,
        opacity: el.opacity,
        width: el.width,
        height: el.height,
        x: el.x,
        y: el.y,
        fillHex: el.type === 'text' ? (el.color ?? '#ffffff') : el.fill,
        strokeHex: el.stroke,
        strokeWeight: el.strokeWidth,
        cornerRadius: el.borderRadius,
        characters: el.type === 'text' ? (el.text ?? '') : undefined,
        fontSize: el.type === 'text' ? (el.fontSize ?? 16) : undefined,
        clipsContent: el.type === 'frame' ? el.clipContent !== false : undefined,
      });
    });
  });

  return nodes;
}

/**
 * Encode a DesignDocument into a `fig-kiwi` binary `canvas.fig` buffer.
 * Format: 8-byte "fig-kiwi" header + u32le version + length-prefixed deflateRaw schema + length-prefixed deflateRaw data.
 */
export function encodeCanvasFig(doc: DesignDocument): Buffer {
  const schemaBytes = encodeBinarySchema(FIG_SCHEMA);
  const compressedSchema = zlib.deflateRawSync(schemaBytes);

  const dataWriter = new KiwiByteBuffer();
  const nodes = collectNodes(doc);
  dataWriter.writeVarUint(1); dataWriter.writeVarUint(1); // sessionID
  dataWriter.writeVarUint(2); dataWriter.writeVarUint(0); // ackID
  dataWriter.writeVarUint(3); dataWriter.writeVarUint(nodes.length); // nodeChanges array
  for (const node of nodes) {
    writeNodeChange(dataWriter, node);
  }
  dataWriter.writeVarUint(0); // end Message

  const compressedData = zlib.deflateRawSync(dataWriter.toUint8Array());

  const header = Buffer.alloc(12);
  header.write(FIG_KIWI_MAGIC, 0, 'ascii');
  header.writeUInt32LE(FIG_KIWI_VERSION, 8);

  const schemaLen = Buffer.alloc(4);
  schemaLen.writeUInt32LE(compressedSchema.length, 0);

  const dataLen = Buffer.alloc(4);
  dataLen.writeUInt32LE(compressedData.length, 0);

  return Buffer.concat([header, schemaLen, compressedSchema, dataLen, compressedData]);
}
