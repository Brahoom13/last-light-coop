// server.js
// 2-player co-op server for "The Last Light"

const http = require("http");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end("Last Light co-op server running.");
});

const wss = new WebSocket.Server({ server });

// --- World state ---
let players = {}; // key: clientId -> { role, x,y,z,yaw,pitch, lanternOn }
let switchAOn = false;
let switchBOn = false;
let doorOpen = false;

// Fuel cans identified by id; picked = true means removed
let fuelCans = [
  { id: "A", x: -7.0, y: 0.4, z: 4.5, picked: false },
  { id: "B", x:  7.0, y: 0.4, z: -1.5, picked: false }
];

function getCurrentRoles() {
  const roles = { P1: null, P2: null };
  for (const [id, p] of Object.entries(players)) {
    if (p.role === "P1") roles.P1 = id;
    if (p.role === "P2") roles.P2 = id;
  }
  return roles;
}

function assignRole(requestedRole) {
  const roles = getCurrentRoles();
  if (requestedRole === "P1") {
    if (!roles.P1) return "P1";
    if (!roles.P2) return "P2";
  } else if (requestedRole === "P2") {
    if (!roles.P2) return "P2";
    if (!roles.P1) return "P1";
  }
  // Both taken or invalid -> null (reject)
  return null;
}

function broadcastWorldState() {
  const snapshot = {
    type: "world",
    players,
    switchAOn,
    switchBOn,
    doorOpen,
    fuelCans
  };
  const msg = JSON.stringify(snapshot);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

wss.on("connection", (ws) => {
  const clientId = Math.random().toString(36).slice(2);
  let myRole = null;

  console.log("Client connected:", clientId);

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    if (msg.type === "hello") {
      const requestedRole = msg.role === "P2" ? "P2" : "P1";
      const assigned = assignRole(requestedRole);
      if (!assigned) {
        ws.send(JSON.stringify({ type: "error", message: "Both roles taken." }));
        ws.close();
        return;
      }
      myRole = assigned;
      players[clientId] = {
        role: myRole,
        x: 0, y: 1.6, z: 10,
        yaw: 0, pitch: 0,
        lanternOn: true
      };
      ws.send(JSON.stringify({ type: "role", role: myRole }));
      broadcastWorldState();
      return;
    }

    if (!myRole || !players[clientId]) return;

    if (msg.type === "state") {
      const p = players[clientId];
      p.x = msg.x;
      p.y = msg.y;
      p.z = msg.z;
      p.yaw = msg.yaw;
      p.pitch = msg.pitch;
      p.lanternOn = !!msg.lanternOn;
      broadcastWorldState();
    }

    if (msg.type === "toggleSwitch") {
      if (msg.which === "A") switchAOn = !switchAOn;
      if (msg.which === "B") switchBOn = !switchBOn;
      if (switchAOn && switchBOn && !doorOpen) {
        doorOpen = true;
      }
      broadcastWorldState();
    }

    if (msg.type === "pickupFuel") {
      const id = msg.id;
      const can = fuelCans.find(c => c.id === id);
      if (can && !can.picked) {
        can.picked = true;
        broadcastWorldState();
      }
    }
  });

  ws.on("close", () => {
    console.log("Client disconnected:", clientId);
    delete players[clientId];
    broadcastWorldState();
  });
});

server.listen(PORT, () => {
  console.log("Server listening on port", PORT);
});
