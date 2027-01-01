public class Main {
    public static void main(String[] args) {
        int[] numbers = {10, 20, 0, 40};

        Calculator calculator = new Calculator();

        for (int i = 0; i < numbers.length; i++) {
            int result = calculator.divide(100, numbers[i]);
            System.out.println(result);
        }
    }
}