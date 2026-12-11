#!/usr/bin/env bash
# 足場点検: create the database. Run once in Azure Cloud Shell (Bash).
# The website itself is on GitHub Pages; Azure only holds one table.
#   resource group ashiba-tenken-rg, storage account, table "atdocs"
# At the end it prints the 接続リンク. Running it again keeps the data and prints the link again.
set -euo pipefail
RG="ashiba-tenken-rg"
LOC="japaneast"
TABLE="atdocs"
SITE="https://asanuma-apps.github.io/ashiba/"
ORIGIN="https://asanuma-apps.github.io"
SUB=$(az account show --query id -o tsv)
ST="ashiba$(printf %s "$SUB" | md5sum | cut -c1-10)"
echo "== subscription: $(az account show --query name -o tsv)"
az provider register --namespace Microsoft.Storage --wait -o none
az group create -n "$RG" -l "$LOC" -o none
if ! az storage account show -n "$ST" -g "$RG" -o none 2>/dev/null; then
  echo "== creating storage account $ST"
  az storage account create -n "$ST" -g "$RG" -l "$LOC" --sku Standard_LRS --kind StorageV2 \
     --min-tls-version TLS1_2 --allow-blob-public-access false -o none
fi
CS=$(az storage account show-connection-string -n "$ST" -g "$RG" --query connectionString -o tsv)
az storage table create -n "$TABLE" --connection-string "$CS" -o none
echo "== CORS: only $ORIGIN may call the table from a browser"
az storage cors clear --services t --connection-string "$CS" -o none
az storage cors add --services t --methods GET PUT OPTIONS --origins "$ORIGIN" --allowed-headers '*' \
   --exposed-headers '*' --max-age 3600 --connection-string "$CS" -o none
echo "== key for this table only (read / add / update, no delete, until 2036)"
SAS=$(az storage table generate-sas --name "$TABLE" --permissions rau --expiry 2036-12-01T00:00Z \
      --https-only --connection-string "$CS" -o tsv)
KEY=$(printf '%s?%s' "$ST" "$SAS" | base64 -w0 | tr '+/' '-_' | tr -d '=')
echo
echo "==================================================="
echo " 完成。下面是管理用的接続リンク（不要发给别人）："
echo
echo "${SITE}#/setup/${KEY}"
echo
echo "==================================================="
