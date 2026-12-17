# Image du site Tekkos en local : même PHP, mêmes extensions et mêmes modules Apache que la
# production (Debian 13, Apache 2, mod_php 8.4). Construite par compose.yaml, contexte infra/.
FROM php:8.4-apache

# Extensions PHP de la prod. mbstring, curl, fileinfo et xml sont déjà compilées dans l'image ;
# il manque pdo_mysql, intl et zip. unzip et git servent à Composer.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libicu-dev libzip-dev unzip git \
    && docker-php-ext-install -j"$(nproc)" pdo_mysql intl zip \
    && rm -rf /var/lib/apt/lists/*

# Composer, pour lancer « composer install » dans le conteneur (aucun PHP requis sur la machine)
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
ENV COMPOSER_ALLOW_SUPERUSER=1

# Modules Apache de la prod (ssl en moins : pas de HTTPS en local)
RUN a2enmod rewrite headers setenvif

# php.ini : base « production » de PHP, puis le fichier de la prod, puis les deux exceptions
# locales (cookie sans Secure, erreurs affichées). Les fichiers de conf.d sont lus par ordre
# alphabétique : zz-… passe après 99-….
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY php/99-tekkos.ini /usr/local/etc/php/conf.d/99-tekkos.ini
COPY dev/zz-tekkos-local.ini /usr/local/etc/php/conf.d/zz-tekkos-local.ini

# Hôte virtuel local : la conf de prod, en HTTP
COPY dev/tekkos-local.conf /etc/apache2/sites-available/tekkos.conf
RUN a2dissite 000-default && a2ensite tekkos

# Point d'entrée : écrit le .env du conteneur puis lance Apache
COPY dev/entrypoint.sh /usr/local/bin/tekkos-entrypoint
RUN chmod 755 /usr/local/bin/tekkos-entrypoint

WORKDIR /var/www/tekkos
ENTRYPOINT ["tekkos-entrypoint"]
CMD ["apache2-foreground"]
