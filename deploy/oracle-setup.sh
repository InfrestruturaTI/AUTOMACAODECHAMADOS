#!/usr/bin/env bash
#
# Prepara uma VM Ubuntu recem-criada na Oracle Cloud para rodar a automacao.
# Roda uma vez, como usuario ubuntu (nao como root):
#
#   bash deploy/oracle-setup.sh
#
set -euo pipefail

echo "==> Atualizando pacotes"
sudo apt-get update -y
sudo apt-get upgrade -y

echo "==> Instalando Docker + plugin do Compose"
if ! command -v docker >/dev/null 2>&1; then
	sudo install -m 0755 -d /etc/apt/keyrings
	curl -fsSL https://download.docker.com/linux/ubuntu/gpg |
		sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
	sudo chmod a+r /etc/apt/keyrings/docker.gpg

	echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" |
		sudo tee /etc/apt/sources.list.d/docker.list >/dev/null

	sudo apt-get update -y
	sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
	sudo usermod -aG docker "$USER"
else
	echo "Docker ja instalado - pulando"
fi

# As imagens Ubuntu da Oracle vem com uma regra REJECT no fim da chain INPUT do
# iptables. Liberar 80/443 apenas na Security List do console NAO e suficiente:
# o pacote chega na VM e morre aqui. Por isso a regra entra ANTES do REJECT.
echo "==> Liberando 80/443 no iptables da VM"
for port in 80 443; do
	if ! sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
		sudo iptables -I INPUT 6 -p tcp --dport "$port" -j ACCEPT
		echo "porta $port liberada"
	else
		echo "porta $port ja estava liberada"
	fi
done

echo "==> Tornando as regras permanentes (sobrevivem a reboot)"
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent netfilter-persistent
sudo netfilter-persistent save

# A cota Always Free costuma vir sem swap. O WAHA sobe um Chromium e o pico de
# memoria na leitura do QR code e o momento mais provavel de OOM kill.
echo "==> Criando swap de 2G (se ainda nao existir)"
if ! sudo swapon --show | grep -q '/swapfile'; then
	sudo fallocate -l 2G /swapfile
	sudo chmod 600 /swapfile
	sudo mkswap /swapfile
	sudo swapon /swapfile
	echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
else
	echo "swap ja configurado - pulando"
fi

echo "==> Ativando atualizacoes de seguranca automaticas"
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y unattended-upgrades
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

echo
echo "======================================================"
echo "Pronto. Agora:"
echo "  1. Saia e entre de novo no SSH (pro grupo docker valer)"
echo "  2. Copie o projeto e o .env pra ca (ver DEPLOY.md)"
echo "  3. chmod 600 .env"
echo "  4. docker compose -f docker-compose.prod.yml up -d --build"
echo "======================================================"
