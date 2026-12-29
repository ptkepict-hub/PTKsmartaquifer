const $ = (id) => document.getElementById(id);
let csrfToken = "";
let isAdmin = false;
let currentMode = "UNKNOWN";

const sensorNames = [
  "Sensor 01 · Upper layer", "Sensor 02 · Layer 2", "Sensor 03 · Layer 3",
  "Sensor 04 · Layer 4", "Sensor 05 · Layer 5", "Sensor 06 · Bottom layer"
];

function setConnection(connected, label) {
  $("connectionDot").className = connected ? "online" : "offline";
  $("connectionText").textContent = label;
}

function renderSensors(values) {
  const grid = $("sensorGrid");
  grid.innerHTML = "";
  values.forEach((value, index) => {
    const card = document.createElement("article");
    card.className = "sensor-card";
    const name = document.createElement("span");
    name.textContent = sensorNames[index];
    const reading = document.createElement("strong");
    reading.textContent = Number.isInteger(value) ? value : "—";
    const note = document.createElement("small");
    // Raw ADC values only; calibration is required before assigning moisture labels.
    note.textContent = Number.isInteger(value) ? "Raw analog reading · 0–1023" : "Waiting for data";
    card.append(name, reading, note);
    grid.appendChild(card);
  });
}

async function refreshStatus() {
  try {
    const response = await fetch("/api/status", {cache: "no-store"});
    const data = await response.json();
    setConnection(data.connected, data.connected ? "Arduino connected" : "Arduino offline");
    $("arduinoStatus").textContent = data.connected ? "Connected" : "Not connected";
    $("arduinoMessage").textContent = data.message || "Waiting for Arduino";
    $("dataSource").textContent = data.source || "No data";
    $("modeText").textContent = data.mode || "UNKNOWN";
    $("pumpStatus").textContent = data.pump === true ? "ON" : data.pump === false ? "OFF" : "Unknown";
    $("lastUpdate").textContent = data.last_seen ? new Date(data.last_seen).toLocaleTimeString() : "—";
    renderSensors(Array.isArray(data.sensors) ? data.sensors : [null,null,null,null,null,null]);
    currentMode = data.mode || "UNKNOWN";
    updateControls();
    if (data.admin && !isAdmin) {
      isAdmin = true;
      showAdmin();
    }
  } catch (error) {
    setConnection(false, "Host unavailable");
    $("arduinoStatus").textContent = "Host unavailable";
    $("arduinoMessage").textContent = "The laptop host server cannot be reached.";
  }
}

function updateControls() {
  $("startButton").disabled = !isAdmin || currentMode !== "MANUAL";
  $("stopButton").disabled = !isAdmin || currentMode !== "MANUAL";
  $("normalButton").disabled = !isAdmin;
  $("manualButton").disabled = !isAdmin;
  $("modeHint").textContent = currentMode === "MANUAL"
    ? "Manual mode is active. Admin motor controls are enabled."
    : "Normal mode lets the Arduino follow its programmed sensor rules.";
}

function showAdmin() {
  $("adminPanel").classList.remove("hidden");
  $("adminOpen").classList.add("hidden");
  $("logoutButton").classList.remove("hidden");
  $("footerState").textContent = "Administrator session active";
  updateControls();
}

function showPublic() {
  isAdmin = false;
  csrfToken = "";
  $("adminPanel").classList.add("hidden");
  $("adminOpen").classList.remove("hidden");
  $("logoutButton").classList.add("hidden");
  $("footerState").textContent = "Public monitoring view";
}

$("adminOpen").addEventListener("click", () => {
  $("loginMessage").textContent = "";
  $("adminPassword").value = "";
  $("loginDialog").showModal();
});
$("closeLogin").addEventListener("click", () => $("loginDialog").close());

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("loginSubmit").disabled = true;
  $("loginMessage").textContent = "Checking credentials…";
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({password: $("adminPassword").value})
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.message || "Login failed.");
    csrfToken = result.csrf;
    isAdmin = true;
    $("loginMessage").textContent = "Access granted.";
    $("loginMessage").className = "form-message success";
    setTimeout(() => {
      $("loginDialog").close();
      showAdmin();
    }, 350);
  } catch (error) {
    $("loginMessage").textContent = error.message;
    $("loginMessage").className = "form-message";
  } finally {
    $("loginSubmit").disabled = false;
  }
});

$("logoutButton").addEventListener("click", async () => {
  await fetch("/api/logout", {method:"POST"});
  showPublic();
});

async function sendCommand(command) {
  const feedback = $("controlFeedback");
  feedback.textContent = "Sending command…";
  const buttons = [$("normalButton"), $("manualButton"), $("startButton"), $("stopButton")];
  buttons.forEach(button => button.disabled = true);
  try {
    const response = await fetch("/api/control", {
      method: "POST",
      headers: {"Content-Type":"application/json", "X-CSRF-Token":csrfToken},
      body: JSON.stringify({command})
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.message || "Command was not accepted.");
    feedback.textContent = result.message;
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    updateControls();
  }
}
$("normalButton").addEventListener("click", () => sendCommand("NORMAL"));
$("manualButton").addEventListener("click", () => sendCommand("MANUAL"));
$("startButton").addEventListener("click", () => sendCommand("START"));
$("stopButton").addEventListener("click", () => sendCommand("STOP"));

refreshStatus();
setInterval(refreshStatus, 1000);
