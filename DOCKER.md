# Docker Setup for Karaoke Forever

This repository includes Docker Compose setup for running Karaoke Forever with the AutoLyrixAlignService for automatic vocal removal and lyrics alignment.

## Architecture Overview

**Two independent containers (not nested):**
- **karaoke-forever**: React web app + Express backend (Node.js)
- **AutoLyrixAlignService**: Lyrics alignment API (Node.js + Kaldi + NUS AutoLyrixAlign tools)

Both containers run on a shared Docker network and communicate via HTTP. This is the standard Docker pattern - NOT container-in-container.

## Quick Start

1. **Clone the repository with submodules:**
   ```bash
   git clone --recurse-submodules https://github.com/gazugafan/karaoke-forever.git
   cd karaoke-forever
   ```

   If you already cloned without submodules:
   ```bash
   git submodule update --init --recursive
   ```

2. **Create required directories:**
   ```bash
   mkdir -p media/karaoke data
   ```

3. **Start the services:**
   ```bash
   docker compose up -d
   ```

4. **Access Karaoke Forever:**
   - Open your browser to `http://localhost:8090`
   - Create an admin account and start using the app

## Services

### Karaoke Forever (Port 8090)
The main karaoke application with web interface and player.
- Web UI: `http://localhost:8090`
- Database and config persisted in `./data`

### AutoLyrixAlignService (Port 3001)
Service for automatic vocal removal and word-level lyrics alignment. Requires 13-20GB of RAM.
- API: `http://localhost:3001`
- Uses the helvio/kaldi Docker image with NUS AutoLyrixAlign pre-installed
- Processes alignment tasks in a queue (concurrency: 1)

## Configuration

### Lyrics

Lyrics are looked up on [LRCLIB](https://lrclib.net), which needs no account or API key.

### Volumes

- `./media` - Place your karaoke media files here
- `./media/karaoke` - Output directory for generated karaoke files (from AutoLyrixAlignService)
- `./data` - Persistent storage: the database, logs, processed YouTube songs (`songs/`) and the Spleeter model (`pretrained_models/`). Back this folder up.

### Docker Compose Customization

Edit `docker-compose.yml` to:
- Change port mappings (lines with `ports:`)
- Adjust memory limits for AutoLyrixAlignService (lines with `memory:`)
- Modify volume mount points

## Enabling Features

### YouTube Search
1. Access Karaoke Forever at `http://localhost:8090`
2. Login with your admin account
3. Go to Account → YouTube preferences
4. Enable YouTube search
5. Optionally add yt-dlp options (e.g., for proxy/cookie support)

### Automatic Lyrics Alignment
1. In Karaoke Forever, when downloading from YouTube, select "Align lyrics" option
2. The service will automatically remove vocals and align lyrics to the music

## System Requirements

### Full Setup (with AutoLyrixAlignService):
- **RAM**: 16-20GB (13GB minimum)
- **Disk Space**: 16GB initially (13GB after setup)
- **CPU**: Multi-core recommended for faster processing
- **OS**: Linux recommended (tested on Linux; Windows/Mac via Docker Desktop)

## Useful Commands

```bash
# Start services in background
docker compose up -d

# View logs (all services)
docker compose logs -f

# View logs for specific service
docker compose logs -f karaoke-forever
docker compose logs -f karaokeer

# Stop services
docker compose down

# Rebuild after code changes
docker compose up -d --build

# Force rebuild (clear cache)
docker compose build --no-cache && docker compose up -d

# Remove the containers (data in ./data is kept)
docker compose down
```

## Troubleshooting

### Port conflicts
If ports 8090 or 3001 are already in use, edit `docker-compose.yml`:
```yaml
services:
  karaoke-forever:
    ports:
      - "8080:3000"  # Change 8080 to your preferred port
```

### Out of memory
If AutoLyrixAlignService crashes with memory errors:
1. Ensure you have at least 16GB of free RAM
2. Close other applications
3. Adjust memory limits in `docker-compose.yml` if needed

### Submodule not found
If AutoLyrixAlignService directory is empty:
```bash
git submodule update --init --recursive
```

### Database reset between rebuilds
The database is `./data/database.sqlite3` and is kept on rebuilds. If it isn't there, check that
`KF_SERVER_PATH_DATA` in `docker-compose.yml` points to the folder `./data` is mounted on.

## File Structure

```
karaoke-forever/
├── .gitignore               # Git ignore rules
├── Dockerfile               # Main Karaoke Forever container
├── docker-compose.yml       # Container orchestration
├── DOCKER.md               # This file
├── AutoLyrixAlignService/   # Lyrics alignment service (submodule)
│   └── Dockerfile           # AutoLyrixAlignService container
├── media/                   # Volume mount for media files
│   └── karaoke/            # Generated karaoke output
├── data/                    # Volume mount for persistent data
├── build/                   # Webpack build output
├── server/                  # Backend server code
├── src/                     # Frontend React code
└── ...
```

## Advanced Configuration

### Running AutoLyrixAlignService in standalone mode
```bash
cd AutoLyrixAlignService
docker build -t autolyrix-align .
docker run -p 3000:3000 -v /path/to/media:/media/karaoke autolyrix-align
```

## More Information

- [Karaoke Forever Documentation](https://www.karaoke-forever.com/docs/)
- [AutoLyrixAlignService](AutoLyrixAlignService/README.md)
- [Main README](README.md)
- [NUS AutoLyrixAlign](https://github.com/chitralekha18/AutoLyrixAlign)


### How Services Communicate

```
┌─────────────────────────────────┐
│  Docker Host (Linux/Docker Desktop) │
├─────────────────────────────────┤
│                                 │
│  ┌─────────────────┐  ┌───────────────┐
│  │ Container 1     │=>│ Container 2   │
│  │ karaoke-forever │  │ AutoLyrixAlign│
│  │ Port 8090       │  │ Port 3001     │
│  └─────────────────┘  └───────────────┘
│      Shared Docker Network (http://karaokeer:3000)
│
└─────────────────────────────────┘
```
