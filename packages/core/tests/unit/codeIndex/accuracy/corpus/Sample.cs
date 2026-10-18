using System.Collections.Generic;

namespace Billing //@ module Billing
{
    public record Pair(int Left, int Right); //@ class Pair end

    public interface IRepository<T> //@ interface IRepository
    {
        T Find(string id); //@ function Find end
    } //@end IRepository

    public enum Mode { Idle, Busy } //@ enum Mode end ; variable Idle end optional ; variable Busy end optional

    public struct Point //@ class Point
    {
        public double X; //@ variable X end optional
    } //@end Point

    public class Invoice : IRepository<string> //@ class Invoice
    {
        public const int MaxRetries = 3; //@ variable MaxRetries end
        public decimal Total { get; set; } //@ variable Total end
        private readonly List<string> _lines = new(); //@ variable _lines end optional

        public Invoice(decimal total) //@ function Invoice
        {
            Total = total;
        } //@end Invoice

        public decimal Twice() => Total * 2; //@ function Twice end

        public string Find(string id) //@ function Find
        {
            var text = "} void Fake() {}";
            foreach (var line in _lines) { if (line == id) { return line; } }
            return text;
        } //@end Find

        public static async System.Threading.Tasks.Task<int> LoadAsync(string path) //@ function LoadAsync
        {
            await System.Threading.Tasks.Task.Yield();
            return path.Length;
        } //@end LoadAsync
    } //@end Invoice
} //@end Billing
