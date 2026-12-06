"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

/** Rows of the mesh. One texture is bent through these, so the curl has no strip seams. */
const ROW_COUNT = 160;
/** Cylinder radius in px. About one turn of this stays visible; the rest is inside the tube. */
const ROLL_RADIUS = 26;
const VISIBLE_ANGLE = Math.PI * 1.05;
const PERSPECTIVE = 1400;

const VERTEX_SHADER = `
attribute vec2 aCorner;
uniform float uSheetHeight;
uniform float uFrameHeight;
uniform float uFlatHeight;
uniform float uRadius;
uniform float uVisibleAngle;
uniform float uPerspective;

varying vec2 vUv;
varying float vShade;
varying float vHidden;

void main() {
  float imageY = aCorner.y * uSheetHeight;
  float y = imageY;
  float z = 0.0;
  float shade = 0.0;
  float hidden = 0.0;
  float distance = imageY - uFlatHeight;

  if (distance > 0.0) {
    float angle = distance / uRadius;
    y = uFlatHeight + uRadius * sin(angle);
    z = uRadius * (1.0 - cos(angle));
    shade = sin(min(angle, 3.14159265)) * 0.35;
    if (angle > uVisibleAngle) hidden = 1.0;
  }

  float scale = uPerspective / (uPerspective - z);
  float clipX = (aCorner.x * 2.0 - 1.0) * scale;
  float clipY = (1.0 - (y / uFrameHeight) * 2.0) * scale;
  gl_Position = vec4(clipX, clipY, -z / uPerspective, 1.0);
  vUv = vec2(aCorner.x, 1.0 - aCorner.y);
  vShade = shade;
  vHidden = hidden;
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
uniform sampler2D uTexture;
varying vec2 vUv;
varying float vShade;
varying float vHidden;

void main() {
  if (vHidden > 0.5) discard;
  if (!gl_FrontFacing) {
    gl_FragColor = vec4(0.953, 0.941, 0.910, 1.0);
    return;
  }
  vec4 color = texture2D(uTexture, vUv);
  gl_FragColor = vec4(color.rgb * (1.0 - vShade), 1.0);
}
`;

type PaperRollProps = {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** 0 is flat. 1 is rolled up, with the tube at the top so the sheet pays out downward. */
  progress: number;
};

export type PaperRollHandle = {
  /** Paint this progress on the current frame, without waiting for a React render. */
  setProgress: (value: number) => void;
};

export const PaperRoll = forwardRef<PaperRollHandle, PaperRollProps>(function PaperRoll(
  { src, alt, width, height, progress },
  ref,
) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const drawRef = useRef<(() => void) | null>(null);
  const progressRef = useRef(progress);
  const [webglFailed, setWebglFailed] = useState(false);

  useImperativeHandle(ref, () => ({
    setProgress(value: number) {
      progressRef.current = clamp01(value);
      drawRef.current?.();
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
    });
    if (!gl) {
      setWebglFailed(true);
      return;
    }

    const program = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    if (!program) {
      setWebglFailed(true);
      return;
    }

    const positionBuffer = gl.createBuffer();
    const indexBuffer = gl.createBuffer();
    const mesh = createMesh();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const corner = gl.getAttribLocation(program, "aCorner");
    const uniforms = {
      sheetHeight: gl.getUniformLocation(program, "uSheetHeight"),
      frameHeight: gl.getUniformLocation(program, "uFrameHeight"),
      flatHeight: gl.getUniformLocation(program, "uFlatHeight"),
      radius: gl.getUniformLocation(program, "uRadius"),
      visibleAngle: gl.getUniformLocation(program, "uVisibleAngle"),
      perspective: gl.getUniformLocation(program, "uPerspective"),
      texture: gl.getUniformLocation(program, "uTexture"),
    };

    let image: HTMLImageElement | null = null;
    let disposed = false;

    const upload = (next: HTMLImageElement) => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, next);
    };

    const draw = () => {
      const frame = frameRef.current;
      if (disposed || !image || !frame) return;

      const sheetWidth = frame.clientWidth;
      const sheetHeight = frame.clientHeight;
      if (sheetWidth <= 0 || sheetHeight <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.max(1, Math.round(sheetWidth * dpr));
      const pixelHeight = Math.max(1, Math.round(sheetHeight * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }

      const amount = clamp01(progressRef.current);
      const flat = sheetHeight * (1 - amount);
      const shadow = shadowRef.current;
      if (shadow) {
        shadow.style.opacity = amount > 0.02 ? "1" : "0";
        shadow.style.top = `${flat}px`;
      }

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);

      gl.uniform1f(uniforms.sheetHeight, sheetHeight);
      gl.uniform1f(uniforms.frameHeight, sheetHeight);
      gl.uniform1f(uniforms.flatHeight, flat);
      gl.uniform1f(uniforms.radius, ROLL_RADIUS);
      gl.uniform1f(uniforms.visibleAngle, VISIBLE_ANGLE);
      gl.uniform1f(uniforms.perspective, PERSPECTIVE);
      gl.uniform1i(uniforms.texture, 0);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    };

    drawRef.current = draw;

    const frame = frameRef.current;
    const observer = new ResizeObserver(() => draw());
    if (frame) observer.observe(frame);

    const loader = new Image();
    loader.onload = () => {
      if (disposed) return;
      image = loader;
      upload(loader);
      draw();
    };
    loader.src = src;

    return () => {
      disposed = true;
      drawRef.current = null;
      observer.disconnect();
      gl.deleteProgram(program);
      gl.deleteBuffer(positionBuffer);
      gl.deleteBuffer(indexBuffer);
      gl.deleteTexture(texture);
    };
  }, [src]);

  useEffect(() => {
    progressRef.current = progress;
    drawRef.current?.();
  }, [progress]);

  return (
    <div
      ref={frameRef}
      className="relative h-full w-full"
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label={alt}
      />
      {webglFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
      <div
        ref={shadowRef}
        className="pointer-events-none absolute h-4 rounded-[50%] bg-black/20 opacity-0 blur-md"
        style={{ left: "8%", right: "8%" }}
      />
    </div>
  );
});

function clamp01(value: number) {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function createMesh() {
  const positions = new Float32Array((ROW_COUNT + 1) * 4);
  let offset = 0;
  for (let row = 0; row <= ROW_COUNT; row += 1) {
    const y = row / ROW_COUNT;
    positions[offset++] = 0;
    positions[offset++] = y;
    positions[offset++] = 1;
    positions[offset++] = y;
  }

  const indices = new Uint16Array(ROW_COUNT * 6);
  let index = 0;
  for (let row = 0; row < ROW_COUNT; row += 1) {
    const topLeft = row * 2;
    const topRight = topLeft + 1;
    const bottomLeft = topLeft + 2;
    const bottomRight = topLeft + 3;
    indices[index++] = topLeft;
    indices[index++] = bottomLeft;
    indices[index++] = topRight;
    indices[index++] = topRight;
    indices[index++] = bottomLeft;
    indices[index++] = bottomRight;
  }

  return { positions, indices };
}

function createProgram(gl: WebGLRenderingContext, vertexSource: string, fragmentSource: string) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertex || !fragment) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}
