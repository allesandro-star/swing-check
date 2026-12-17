// Swing Check — finds the body pose in each video frame and draws a skeleton on top.
// Everything happens inside the browser. The video never leaves the phone.

// 1. Load the MediaPipe library from a CDN (a public file server on the internet).
//    The version number is pinned so the app doesn't break if MediaPipe changes later.
import {
  FilesetResolver,
  PoseLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

// 2. Grab the page elements we need to work with.
const statusEl = document.getElementById("status");
const fileInput = document.getElementById("file-input");
const stage = document.getElementById("stage");
const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const controls = document.getElementById("controls");
const playButton = document.getElementById("play-button");
const slowButton = document.getElementById("slow-button");

let poseLandmarker = null; // the AI model, once it has loaded
let lastPose = null;       // the most recent skeleton we found
let lastVideoTime = -1;    // which video moment we last analyzed
let videoUrl = null;       // temporary link to the chosen video file

// 3. Load the pose model. We try the phone's graphics chip (GPU) first because it is
//    faster, and fall back to the normal processor (CPU) if that fails.
async function loadModel() {
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
  });
  try {
    return await PoseLandmarker.createFromOptions(vision, options("GPU"));
  } catch (err) {
    console.warn("GPU not available, using CPU instead.", err);
    return await PoseLandmarker.createFromOptions(vision, options("CPU"));
  }
}

loadModel()
  .then((model) => {
    poseLandmarker = model;
    statusEl.textContent = video.src ? "" : "Model siap. Unggah video swing.";
  })
  .catch((err) => {
    console.error(err);
    statusEl.textContent = "Gagal memuat model. Periksa koneksi internet lalu muat ulang halaman.";
  });

// 4. When the user picks a video, show it and start playing.
fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (!file) return;

  // Make a temporary local link to the file. Nothing is uploaded anywhere.
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = URL.createObjectURL(file);

  lastPose = null;
  lastVideoTime = -1;
  video.playbackRate = 1;
  slowButton.classList.remove("active");
  video.src = videoUrl;
  stage.hidden = false;
  controls.hidden = false;
  if (poseLandmarker) statusEl.textContent = "";

  // Allow picking the same file again later.
  fileInput.value = "";
});

// 5. Once the video knows its size, shape the box and the canvas to match it exactly.
video.addEventListener("loadedmetadata", () => {
  stage.style.setProperty("--ar", video.videoWidth / video.videoHeight);
  // The canvas draws at the video's real resolution, so points land on the right pixels.
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  video.play().catch(() => updatePlayButton());
});

// 6. Play/Pause and slow-motion buttons.
playButton.addEventListener("click", () => {
  if (video.paused) video.play();
  else video.pause();
});

slowButton.addEventListener("click", () => {
  const slow = video.playbackRate !== 0.25;
  video.playbackRate = slow ? 0.25 : 1;
  slowButton.classList.toggle("active", slow);
  slowButton.textContent = slow ? "Kecepatan normal" : "Gerak lambat 0.25x";
});

function updatePlayButton() {
  playButton.textContent = video.paused ? "Putar" : "Jeda";
}
video.addEventListener("play", updatePlayButton);
video.addEventListener("pause", updatePlayButton);
video.addEventListener("ended", updatePlayButton);

// 7. The main loop: on every frame, ask the model where the body is, then draw it.
function processFrame() {
  if (poseLandmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    // In VIDEO mode, MediaPipe needs a timestamp that always goes up,
    // so we use the page clock (performance.now) rather than the video's own time.
    const result = poseLandmarker.detectForVideo(video, performance.now());
    lastPose = result.landmarks[0] || null;
  }
  drawSkeleton(lastPose);
  scheduleNextFrame();
}

// Safari and Chrome can tell us exactly when a new video frame appears
// (requestVideoFrameCallback). Older browsers just use the screen refresh.
function scheduleNextFrame() {
  if ("requestVideoFrameCallback" in video && !video.paused) {
    video.requestVideoFrameCallback(processFrame);
  } else {
    requestAnimationFrame(processFrame);
  }
}
scheduleNextFrame();

// 8. Draw the skeleton. Each landmark has x and y from 0 to 1 (a fraction of the
//    picture's width and height), so we multiply by the canvas size to get pixels.
function drawSkeleton(landmarks) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!landmarks) return;

  // Thickness scales with the video size, so it looks the same on any resolution.
  const size = Math.min(canvas.width, canvas.height);
  const lineWidth = Math.max(2, size / 150);
  const radius = Math.max(3, size / 120);

  // Bones: lines between pairs of joints (shoulder to elbow, elbow to wrist, ...).
  ctx.strokeStyle = "#39ff88";
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
    const a = landmarks[start];
    const b = landmarks[end];
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * canvas.width, a.y * canvas.height);
    ctx.lineTo(b.x * canvas.width, b.y * canvas.height);
    ctx.stroke();
  }

  // Joints: small dots on each landmark.
  ctx.fillStyle = "#ffffff";
  for (const point of landmarks) {
    ctx.beginPath();
    ctx.arc(point.x * canvas.width, point.y * canvas.height, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}
