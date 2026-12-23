// A stand-in for an SMTP mail server, used by the email tests (API and
// browser). The server is pointed at it with SMTP_HOST and SMTP_PORT, so no
// mail account or network is needed and nothing is really sent.
//
// Every email it accepts is kept in fake.messages as
//   { from, to: [addresses], subject, text, html, headers, raw, auth }
// with the subject and both bodies decoded. fake.waitFor(test) waits for one.
import net from "node:net";

// "=E2=82=B9" and friends (quoted-printable) to text.
const decodeQ = (text) => {
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    const hex = text.slice(i + 1, i + 3);
    if (text[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(text.charCodeAt(i));
    }
  }
  return Buffer.from(bytes).toString("utf8");
};

const decodeQuotedPrintable = (body) => decodeQ(body.replace(/=\r?\n/g, ""));

// Header values may hold encoded words: =?UTF-8?Q?...?= or =?UTF-8?B?...?=
const decodeWords = (value) =>
  value
    .replace(/(\?=)\s+(=\?)/g, "$1$2")
    .replace(/=\?([^?]+)\?([QqBb])\?([^?]*)\?=/g, (_, _charset, kind, text) =>
      kind.toUpperCase() === "B" ? Buffer.from(text, "base64").toString("utf8") : decodeQ(text.replace(/_/g, " "))
    );

const parseHeaders = (block) => {
  const headers = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = decodeWords(line.slice(colon + 1).trim());
  }
  return headers;
};

// Walks a MIME entity and its parts, collecting the text and HTML bodies.
const readEntity = (raw, found) => {
  const split = raw.search(/\r?\n\r?\n/);
  const headers = parseHeaders(split === -1 ? raw : raw.slice(0, split));
  const body = split === -1 ? "" : raw.slice(split).replace(/^\r?\n\r?\n/, "");
  const type = (headers["content-type"] || "text/plain").toLowerCase();
  if (type.startsWith("multipart/")) {
    const boundary = /boundary="?([^";]+)"?/i.exec(headers["content-type"])?.[1];
    if (boundary) {
      const parts = body.split(`--${boundary}`).slice(1);
      for (const part of parts) {
        if (part.startsWith("--")) break;
        readEntity(part.replace(/^\r?\n/, ""), found);
      }
    }
    return headers;
  }
  const encoding = (headers["content-transfer-encoding"] || "7bit").toLowerCase();
  const content =
    encoding === "quoted-printable" ? decodeQuotedPrintable(body) : encoding === "base64" ? Buffer.from(body, "base64").toString("utf8") : body;
  if (type.startsWith("text/plain") && found.text === undefined) found.text = content.trim();
  if (type.startsWith("text/html") && found.html === undefined) found.html = content;
  return headers;
};

export const parseMessage = (raw) => {
  const found = {};
  const headers = readEntity(raw, found);
  return { headers, subject: headers.subject ?? "", text: found.text ?? "", html: found.html ?? "" };
};

export const startFakeSmtp = async () => {
  const messages = [];
  const sockets = new Set();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    const reply = (line) => socket.write(`${line}\r\n`);
    let buffer = "";
    let mode = "command"; // command | data | auth-plain | auth-user | auth-pass
    let envelope = { from: "", to: [] };
    let data = [];
    let auth = null;
    let pendingUser = "";

    const onLine = (line) => {
      if (mode === "data") {
        if (line === ".") {
          const raw = data.join("\r\n");
          messages.push({ ...envelope, ...parseMessage(raw), raw, auth });
          envelope = { from: "", to: [] };
          data = [];
          mode = "command";
          reply("250 2.0.0 Queued");
        } else {
          data.push(line.startsWith("..") ? line.slice(1) : line);
        }
        return;
      }
      if (mode === "auth-plain") {
        const [, user, pass] = Buffer.from(line, "base64").toString("utf8").split("\0");
        auth = { user, pass };
        mode = "command";
        return reply("235 2.7.0 Authentication successful");
      }
      if (mode === "auth-user") {
        pendingUser = Buffer.from(line, "base64").toString("utf8");
        mode = "auth-pass";
        return reply("334 UGFzc3dvcmQ6");
      }
      if (mode === "auth-pass") {
        auth = { user: pendingUser, pass: Buffer.from(line, "base64").toString("utf8") };
        mode = "command";
        return reply("235 2.7.0 Authentication successful");
      }

      const [verb, ...rest] = line.split(" ");
      const argument = rest.join(" ");
      switch (verb.toUpperCase()) {
        case "EHLO":
          return reply("250-fake-smtp\r\n250-AUTH PLAIN LOGIN\r\n250-8BITMIME\r\n250 SMTPUTF8");
        case "HELO":
          return reply("250 fake-smtp");
        case "AUTH": {
          const [method, initial] = argument.split(" ");
          if (method.toUpperCase() === "PLAIN") {
            if (initial) {
              mode = "auth-plain";
              return onLine(initial);
            }
            mode = "auth-plain";
            return reply("334 ");
          }
          if (method.toUpperCase() === "LOGIN") {
            mode = "auth-user";
            return reply("334 VXNlcm5hbWU6");
          }
          return reply("504 5.5.4 Unknown method");
        }
        case "MAIL":
          envelope.from = /<([^>]*)>/.exec(argument)?.[1] ?? "";
          return reply("250 2.1.0 OK");
        case "RCPT":
          envelope.to.push(/<([^>]*)>/.exec(argument)?.[1] ?? "");
          return reply("250 2.1.5 OK");
        case "DATA":
          mode = "data";
          return reply("354 End data with <CR><LF>.<CR><LF>");
        case "RSET":
          envelope = { from: "", to: [] };
          return reply("250 2.0.0 OK");
        case "NOOP":
          return reply("250 2.0.0 OK");
        case "QUIT":
          reply("221 2.0.0 Bye");
          return socket.end();
        default:
          return reply("502 5.5.2 Command not recognized");
      }
    };

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let end;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        onLine(line);
      }
    });
    reply("220 fake-smtp ESMTP ready");
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  return {
    host: "127.0.0.1",
    port,
    messages,
    // The server environment that sends mail here.
    env: { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_SECURE: "false" },
    // Waits for an email that passes `test` (by default any email).
    async waitFor(test = () => true, timeout = 10000) {
      const deadline = Date.now() + timeout;
      for (;;) {
        const found = messages.find(test);
        if (found) return found;
        if (Date.now() > deadline) {
          throw new Error(`No such email arrived. Got: ${JSON.stringify(messages.map((m) => ({ to: m.to, subject: m.subject })))}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    },
    // Emails sent to one address.
    to: (address) => messages.filter((m) => m.to.includes(address)),
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
};
