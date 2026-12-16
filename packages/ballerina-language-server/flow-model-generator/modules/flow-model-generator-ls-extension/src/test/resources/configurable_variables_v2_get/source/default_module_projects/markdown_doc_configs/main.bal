# My sample `config` value
configurable string inlineCode = "default";

# Address of the **profile**
# ```
# my test config
# ```
configurable string codeBlock = "default";

# Connects to the server.
#
# ```ballerina
# if enabled {
#     connect();
# }
# ```
# Set it to `true` to connect.
configurable boolean taggedCodeBlock = false;
