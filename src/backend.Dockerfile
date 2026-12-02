# The Backend image: the server, with the two built client apps inside it.
# Build it from the workspace folder (src/), because it needs both the Angular workspace and server/:
#   docker build -f backend.Dockerfile -t field-service-backend .
#
# עברית: ה-image של ה-Backend: השרת, ובתוכו שתי אפליקציות הלקוח אחרי build.
# בונים אותו מתיקיית ה-workspace (src/), כי הוא צריך גם את ה-workspace של Angular וגם את server/.

# ── 1. The two client apps · שתי אפליקציות הלקוח ──────────────────────────────────────
FROM node:26-slim AS clients
WORKDIR /workspace

# The dependencies change less often than the code, so they get a layer of their own.
# עברית: התלויות משתנות פחות מהקוד, ולכן הן מקבלות שכבה משלהן.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Only the two apps are built here. The server is built in the next stage, where .NET is.
# עברית: כאן נבנות רק שתי האפליקציות. השרת נבנה בשלב הבא, שבו יש ‎.NET.
ENV NX_DAEMON=false
RUN npx nx run-many -t build -p dispatcher-web technician-pwa

# ── 2. The server · השרת ────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
WORKDIR /server
COPY server/ ./
RUN dotnet publish src/FieldService.Backend -c Release -o /out

# ── 3. What runs · מה שרץ ───────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=server /out ./
COPY --from=clients /workspace/dist/apps ./clients

# Where the server finds the client apps it serves (see Api/ClientApps.cs).
# עברית: איפה השרת מוצא את אפליקציות הלקוח שהוא מגיש (ראו Api/ClientApps.cs).
ENV Clients__Folder=/app/clients

# /data is for what must outlive the container: mount a volume on it. It belongs to the user the
# server runs as, which is not root.
# עברית: ‎/data מיועד למה שחייב לשרוד את הקונטיינר: מחברים אליו volume. הוא שייך למשתמש שהשרת
# רץ בשמו, שאינו root.
RUN mkdir /data && chown $APP_UID /data
USER $APP_UID

# The container listens on plain HTTP, port 8080 (the default of this base image). TLS ends in
# front of it: at Cloud Run, or at a reverse proxy. Behind such a proxy also set
# ASPNETCORE_FORWARDEDHEADERS_ENABLED=true, so the server knows the request came over HTTPS.
# עברית: הקונטיינר מאזין ב-HTTP רגיל, בפורט 8080 (ברירת המחדל של ה-image הזה). ה-TLS מסתיים
# לפניו: ב-Cloud Run, או ב-reverse proxy. מאחורי proxy כזה מגדירים גם
# ASPNETCORE_FORWARDEDHEADERS_ENABLED=true, כדי שהשרת יידע שהבקשה הגיעה ב-HTTPS.
EXPOSE 8080
ENTRYPOINT ["dotnet", "FieldService.Backend.dll"]
