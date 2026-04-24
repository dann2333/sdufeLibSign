# SDUFE Library Sign QR

This project is a small split frontend/backend app built with FastAPI.

- The backend fetches the latest `data` token from `https://libst.sdufe.edu.cn/api.php/v3qrtime` using the required `Referer` and `User-Agent` headers.
- The backend caches the upstream token for 10 seconds to reduce repeated requests when many users refresh at once.
- The frontend uses that token to build three QR codes for `type=1` (`签到`), `type=2` (`暂离`), and `type=3` (`签离`).

## Project structure

- `backend/app/main.py`: FastAPI app and upstream proxy endpoint.
- `frontend/`: static frontend assets.

## Run locally

1. Create and activate a virtual environment.
2. Install dependencies:

   ```powershell
   pip install -r backend/requirements.txt
   ```

3. Start the app:

   ```powershell
   uvicorn backend.app.main:app --reload
   ```

4. Open `http://127.0.0.1:8000`.

## Frontend settings

The page now includes a visible settings form.

- `QR URL template`: edit the URL directly in the page and use `{token}` plus `{type}` as placeholders.
- `Backend API base URL`: point the frontend at another FastAPI server if you host the frontend separately.

Both values are saved in browser local storage, so you do not need to open the console for normal changes.

## Docker

### Build the image

```powershell
docker build -t sdufe-lib-sign:local .
```

### Run the container

```powershell
docker run --rm -p 8000:8000 sdufe-lib-sign:local
```

Then open `http://127.0.0.1:8000`.

### GitHub Actions image build

This repository now includes `.github/workflows/docker-image.yml`.

- Pull requests build the image but do not push it.
- Pushes to `main` or `master`, plus `v*` tags, build and push the image to GitHub Container Registry.
- Published images include both `linux/amd64` and `linux/arm64` variants.
- The published image name is `ghcr.io/<owner>/<repo>`.

The workflow uses the repository `GITHUB_TOKEN`, so the repository needs permission to publish packages to GHCR.
