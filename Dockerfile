# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY music-builder.csproj ./
RUN dotnet restore

COPY . .
RUN dotnet publish -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_NOLOGO=1 \
    DOTNET_CLI_TELEMETRY_OPTOUT=1

# Antiforgery tokens are protected with the Data Protection key ring.
# Mount a volume here so restarts don't invalidate open circuits.
RUN mkdir -p /var/keys && chown -R $APP_UID /var/keys
ENV DataProtection__KeysPath=/var/keys

COPY --from=build --chown=$APP_UID /app/publish .

USER $APP_UID
EXPOSE 8080

ENTRYPOINT ["dotnet", "music_builder.dll"]
