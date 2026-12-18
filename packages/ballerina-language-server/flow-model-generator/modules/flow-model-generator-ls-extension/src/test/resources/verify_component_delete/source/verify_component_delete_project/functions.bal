function fetchWeather() returns json|error {
    return weatherClient->get("/weather");
}

function countDown(int n) returns int {
    return n <= 0 ? 0 : countDown(n - 1);
}
