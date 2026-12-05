var app = WebApplication.CreateBuilder(args).Build();
var conn = Environment.GetEnvironmentVariable("DB_CONN");
app.MapGet("/ping", () => "pong");
app.Run();

public class PingService
{
    public string Reply(string who) { return "pong " + who; }
}
