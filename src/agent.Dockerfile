# The Agent image. Build it from the workspace folder (src/), like the Backend image:
#   docker build -f agent.Dockerfile -t field-service-agent .
#
# עברית: ה-image של ה-Agent. בונים אותו מתיקיית ה-workspace (src/), כמו את ה-image של ה-Backend.

# ── 1. The server · השרת ────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
WORKDIR /server
COPY server/ ./

# The Agent generates its client of the Backend from the document the Backend publishes, at
# /server/../contract (see FieldService.Agent.csproj).
# עברית: ה-Agent מייצר את הלקוח שלו מול ה-Backend מהמסמך שה-Backend מפרסם, בנתיב
# ‎/server/../contract‎ (ראו FieldService.Agent.csproj).
COPY contract/ /contract/
RUN dotnet publish src/FieldService.Agent -c Release -o /out

# ── 2. What runs · מה שרץ ───────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=server /out ./
USER $APP_UID

# Plain HTTP on port 8080, like the Backend image; TLS ends in front of the container.
# עברית: HTTP רגיל בפורט 8080, כמו ב-image של ה-Backend; ה-TLS מסתיים לפני הקונטיינר.
EXPOSE 8080
ENTRYPOINT ["dotnet", "FieldService.Agent.dll"]
