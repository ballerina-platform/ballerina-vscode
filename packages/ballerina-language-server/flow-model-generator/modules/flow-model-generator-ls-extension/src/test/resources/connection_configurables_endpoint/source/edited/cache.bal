import ballerinax/redis;

final redis:Client cache = check new ({connection: {host: "localhost", port: 6379}});
