const express = require('express');
const cors = require('cors');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');
const Database = require('./config/database');
const Routes = require('./routes');
const auctionScheduler = require('./jobs/auction-scheduler');
const { initAuctionSocket } = require('./realtime/auction-socket');

class App {
  constructor() {
    this.app = express();

    // A.3 — One HTTP server shared by Express REST and Socket.io.
    // Do NOT later call app.listen() (that would create a second server without sockets).
    this.server = http.createServer(this.app);

    this.io = new Server(this.server, {
      cors: {
        // Socket.io has its own CORS (Express cors() does not cover the WS handshake)
        origin: process.env.FRONTEND_URL || process.env.APP_URL || 'http://localhost:5173',
        methods: ['GET', 'POST']
      }
    });

    this.database = Database;
    this.routes = Routes;
    this.port = process.env.PORT || 3000;

    // Register JWT auth + auction:join / auction:leave handlers
    initAuctionSocket(this.io);

    this.initializeMiddleware();
    this.initializeRoutes();
    this.initializeErrorHandlers();
  }

  initializeMiddleware() {
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
    this.app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
  }

  initializeRoutes() {
    // Health check route
    this.app.get('/health', (req, res) => {
      res.json({
        success: true,
        message: 'AutoSphere API is running',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'development'
      });
    });

    // API routes
    this.app.use('/api', this.routes);

    // 404 handler
    this.app.use((req, res) => {
      res.status(404).json({
        success: false,
        message: 'Route not found'
      });
    });
  }

  initializeErrorHandlers() {
    // Global error handler
    this.app.use((err, req, res, next) => {
      console.error('Global error:', err);

      // Multer errors
      if (err.name === 'MulterError') {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            message: 'File too large'
          });
        }
      }

      res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Internal server error'
      });
    });
  }

  async initialize() {
    try {
      await this.database.initialize();
      console.log('✅ Application initialized successfully');
    } catch (error) {
      console.error('❌ Application initialization failed:', error);
      throw error;
    }
  }

  async start() {
    try {
      await this.initialize();
      await auctionScheduler.ensureRunning();

      // Listen on the SAME http.Server Socket.io already attached to
      this.server.listen(this.port, () => {
        this.printStartupInfo();
      });
    } catch (error) {
      console.error('Failed to start server:', error);
      process.exit(1);
    }
  }

  printStartupInfo() {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`🚀 AutoSphere API Server`);
    console.log(`${'='.repeat(60)}`);
    console.log(`📍 Server running on: http://localhost:${this.port}`);
    console.log(`📍 Health check: http://localhost:${this.port}/health`);
    console.log(`📍 API Base URL: http://localhost:${this.port}/api`);
    console.log(`📍 Socket.io: same host/port (JWT via handshake.auth.token)`);
    console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`${'='.repeat(60)}\n`);
  }

  async stop() {
    auctionScheduler.stop();
    if (this.server) {
      await new Promise((resolve) => {
        this.server.close(resolve);
      });
      await this.database.close();
      console.log('Server stopped successfully');
    }
  }

  getApp() {
    return this.app;
  }
}

module.exports = App;
