import pino from "pino";

const isDev = process.env.NODE_ENV !== "production";

const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  // Production: JSON murni ke stdout — siap ditelan log aggregator
  // Development: pino-pretty untuk output yang mudah dibaca di terminal
  ...(isDev && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:HH:MM:ss",
        ignore: "pid,hostname",
        messageFormat: "{msg}",
      },
    },
  }),
});

export default logger;
